import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

import {
  fromPromise,
  fromThrowable,
  ok,
  StorageError,
} from "@bettermemory/core";
import { z } from "zod";

import { type Dialect } from "./dialects.ts";

const markerSchema = z.object({
  sessionId: z.string().min(1),
  cwd: z.string().min(1),
});

export type SessionMark = z.infer<typeof markerSchema>;

export const sessionMarker = (home: string, dialect: Dialect) => {
  const folder = join(home, ".bettermemory", ".plugin", "sessions");
  const pathFor = (cwd: string | undefined) =>
    join(
      folder,
      `${dialect}-${cwd === undefined ? "latest" : createHash("sha256").update(cwd).digest("hex").slice(0, 32)}.json`,
    );
  const failed = (action: string, path: string) => (cause: unknown) =>
    new StorageError(
      `Could not ${action} the current session marker ${path}: ${String(cause)}`,
      { cause },
    );
  const writeOne = (path: string, mark: SessionMark) => {
    const tmp = `${path}.${randomUUID()}.tmp`;
    return fromPromise(
      writeFile(tmp, JSON.stringify(mark)).then(() => rename(tmp, path)),
      failed("write", path),
    );
  };
  return {
    write: async (mark: SessionMark) => {
      const made = await fromPromise(
        mkdir(folder, { recursive: true }),
        failed("write", folder),
      );
      if (!made.ok) return made;
      const written = await Promise.all([
        writeOne(pathFor(mark.cwd), mark),
        writeOne(pathFor(undefined), mark),
      ]);
      return written.find((result) => !result.ok) ?? ok(undefined);
    },
    read: async (cwd: string | undefined) => {
      const path = pathFor(cwd);
      const text = await fromPromise(readFile(path, "utf8"), (cause) => cause);
      if (!text.ok) return ok(undefined);
      return fromThrowable(
        () => markerSchema.parse(JSON.parse(text.value)),
        failed("read", path),
      );
    },
  };
};
