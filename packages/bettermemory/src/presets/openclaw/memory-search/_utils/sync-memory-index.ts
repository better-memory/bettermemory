import { z } from "zod";

import { type EmbedFn, type Logger } from "../../../../core/define-plugin.ts";
import {
  type InvalidInputError,
  type StorageError,
} from "../../../../core/result/errors.ts";
import {
  err,
  fromPromise,
  fromThrowable,
  ok,
  type Result,
} from "../../../../core/result/result.ts";
import { type ScopedFileStore } from "../../../../core/scope/create-scoped-file-store.ts";
import { type ScopedIndexStore } from "../../../../core/scope/create-scoped-index-store.ts";
import { type StoredFile } from "../../../../storage/file-store.ts";
import limits from "../../upstream/limits.json" with { type: "json" };

export type MemoryIndexManifest = Record<
  string,
  { etag: string; ids: string[]; vectors: boolean }
>;

interface MemoryIndexing {
  files: ScopedFileStore;
  index: ScopedIndexStore;
  collection: string;
  embed?: EmbedFn | undefined;
  log: Logger;
}

interface Line {
  at: number;
  text: string;
}

const manifestPath = "_index/memory-search.json";
const charsPerToken = 4;
const maxChars = limits.memorySearch.chunkTokens.value * charsPerToken;
const overlapChars =
  limits.memorySearch.chunkOverlapTokens.value * charsPerToken;

const manifestSchema = z.record(
  z.string(),
  z.object({
    etag: z.string(),
    ids: z.array(z.string()),
    vectors: z.boolean(),
  }),
);

const sizeOf = (lines: readonly Line[]): number =>
  lines.reduce((sum, line) => sum + line.text.length + 1, 0);

const passagesOf = (path: string, text: string) => {
  const lines = text.split("\n").map((line, at) => ({ at, text: line }));
  if (lines.at(-1)?.text === "") lines.pop();
  const windows: Line[][] = [];
  const current: Line[] = [];
  for (const line of lines) {
    if (
      current.length > 0 &&
      sizeOf(current) + line.text.length + 1 > maxChars
    ) {
      windows.push([...current]);
      const carried: Line[] = [];
      for (const kept of current.toReversed()) {
        if (sizeOf(carried) + kept.text.length + 1 > overlapChars) break;
        carried.unshift(kept);
      }
      current.splice(
        0,
        current.length,
        ...(sizeOf(carried) + line.text.length + 1 > maxChars ? [] : carried),
      );
    }
    current.push(line);
  }
  if (current.length > 0) windows.push(current);
  return windows.flatMap((window) => {
    const passage = window.map((line) => line.text).join("\n");
    const first = window[0]?.at ?? 0;
    const last = window.at(-1)?.at ?? first;
    return passage.trim() === ""
      ? []
      : [{ id: `${path}#L${first + 1}-L${last + 1}`, text: passage }];
  });
};

export const syncMemoryIndex = async ({
  files,
  index,
  collection,
  embed,
  log,
}: MemoryIndexing): Promise<
  Result<MemoryIndexManifest, StorageError | InvalidInputError>
> => {
  const listed = await files.list("memory/");
  if (!listed.ok) return listed;
  const stored = await files.read(manifestPath);
  if (!stored.ok) return stored;
  const saved =
    stored.value === null
      ? undefined
      : fromThrowable(
          () => manifestSchema.parse(JSON.parse(stored.value?.text ?? "")),
          () => undefined,
        );
  const previous: MemoryIndexManifest = saved?.ok === true ? saved.value : {};
  const reads = await Promise.all(
    [
      "MEMORY.md",
      "USER.md",
      ...listed.value.filter((path) => path.endsWith(".md")),
    ].map(async (path) => ({ path, read: await files.read(path) })),
  );
  const present: { path: string; file: StoredFile }[] = [];
  for (const { path, read } of reads) {
    if (!read.ok) return read;
    if (read.value !== null) present.push({ path, file: read.value });
  }
  const changed = present.filter(({ path, file }) => {
    const entry = previous[path];
    return (
      entry === undefined ||
      entry.etag !== file.etag ||
      (embed !== undefined && !entry.vectors)
    );
  });
  const removed = Object.keys(previous).filter(
    (path) => !present.some((file) => file.path === path),
  );
  if (changed.length === 0 && removed.length === 0) return ok(previous);
  const indexed = changed.map(({ path, file }) => ({
    path,
    etag: file.etag,
    passages: passagesOf(path, file.text),
  }));
  const passages = indexed.flatMap((file) => file.passages);
  const embedded =
    embed === undefined || passages.length === 0
      ? ok(undefined)
      : await fromPromise(
          embed(passages.map((passage) => passage.text)),
          (cause) => cause,
        );
  if (!embedded.ok)
    log.warn(
      `bettermemory could not embed memory files, so memory_search indexed them for keyword search only and will retry: ${String(embedded.error)}`,
    );
  const vectors = embedded.ok ? embedded.value : undefined;
  if (passages.length > 0) {
    const ensured = await index.ensureCollection(collection);
    if (!ensured.ok) return ensured;
    const upserted = await index.upsert(
      collection,
      passages.map((passage, at) => ({
        id: passage.id,
        terms: passage.text,
        vector: vectors?.[at],
        keys: {},
      })),
    );
    if (!upserted.ok) return upserted;
  }
  const next: MemoryIndexManifest = {
    ...Object.fromEntries(
      Object.entries(previous).filter(([path]) => !removed.includes(path)),
    ),
    ...Object.fromEntries(
      indexed.map(({ path, etag, passages: filePassages }) => [
        path,
        {
          etag,
          ids: filePassages.map((passage) => passage.id),
          vectors: vectors !== undefined,
        },
      ]),
    ),
  };
  const stale = [...removed, ...indexed.map(({ path }) => path)].flatMap(
    (path) =>
      (previous[path]?.ids ?? []).filter(
        (id) => !(next[path]?.ids ?? []).includes(id),
      ),
  );
  if (stale.length > 0) {
    const deleted = await index.delete(collection, stale);
    if (!deleted.ok) return deleted;
  }
  const written = await files.write(
    manifestPath,
    JSON.stringify(next),
    stored.value === null
      ? { ifNoneMatch: "*" }
      : { ifMatch: stored.value.etag },
  );
  if (!written.ok && written.error._tag !== "StorageConflictError")
    return err(written.error);
  return ok(next);
};
