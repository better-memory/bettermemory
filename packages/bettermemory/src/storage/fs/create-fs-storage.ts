import { createHash, randomUUID } from "node:crypto";
import {
  appendFile,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import {
  StorageConflictError,
  StorageError,
} from "../../core/result/errors.ts";
import { err, fromPromise, ok, type Result } from "../../core/result/result.ts";
import { createFileTranscripts } from "../../transcripts/file-transcripts/create-file-transcripts.ts";
import { createFileIndex } from "../file-index/create-file-index.ts";
import { type FileStore } from "../file-store.ts";
import { type ResolvedStorage } from "../resolve-storage.ts";

const lockSuffix = ".bettermemory-lock";
const tmpSuffix = ".bettermemory-tmp";
const lockWaitMs = 5;
const staleLockMs = 10_000;
const lockAttempts = (staleLockMs * 1.5) / lockWaitMs;

const codeOf = (cause: unknown): unknown =>
  cause instanceof Error && "code" in cause ? cause.code : undefined;

export const fs = (path = "./.bettermemory"): ResolvedStorage => {
  const root = resolve(path);
  const failed = (action: string, at: string) => (cause: unknown) =>
    new StorageError(`Could not ${action} ${at}: ${String(cause)}`, { cause });
  const locate = (at: string): Result<string, StorageError> => {
    const full = resolve(root, at);
    if (full !== root && !full.startsWith(root + sep))
      return err(new StorageError(`"${at}" is outside the storage folder.`));
    return ok(full);
  };
  const readStored = async (full: string, at: string) => {
    const text = await fromPromise(readFile(full, "utf8"), (cause) => cause);
    if (!text.ok && codeOf(text.error) === "ENOENT") return ok(null);
    if (!text.ok) return err(failed("read", at)(text.error));
    return ok({
      text: text.value,
      etag: createHash("sha256").update(text.value).digest("base64url"),
    });
  };
  const locked = async <T, E>(
    full: string,
    at: string,
    run: () => Promise<Result<T, E>>,
    attemptsLeft = lockAttempts,
  ): Promise<Result<T, E | StorageError>> => {
    const lockPath = `${full}${lockSuffix}`;
    const made = await fromPromise(
      mkdir(dirname(full), { recursive: true }),
      failed("create the folder for", at),
    );
    if (!made.ok) return made;
    const token = randomUUID();
    const taken = await fromPromise(
      writeFile(lockPath, token, { flag: "wx" }),
      (cause) => cause,
    );
    if (taken.ok) {
      const ran = await run();
      const holder = await fromPromise(readFile(lockPath, "utf8"), () => "");
      if (holder.ok && holder.value === token)
        await rm(lockPath, { force: true });
      return ran;
    }
    if (codeOf(taken.error) !== "EEXIST" || attemptsLeft <= 1)
      return err(failed("lock", at)(taken.error));
    const lockStat = await fromPromise(stat(lockPath), (cause) => cause);
    if (lockStat.ok && Date.now() - lockStat.value.mtimeMs > staleLockMs)
      await rm(lockPath, { force: true });
    await sleep(lockWaitMs);
    return locked(full, at, run, attemptsLeft - 1);
  };
  const files: FileStore = {
    capabilities: { append: true, compareAndSwap: true },
    read: async (at) => {
      const full = locate(at);
      if (!full.ok) return full;
      return readStored(full.value, at);
    },
    write: async (at, text, options) => {
      const full = locate(at);
      if (!full.ok) return full;
      return locked<{ etag: string }, StorageError | StorageConflictError>(
        full.value,
        at,
        async () => {
          if (options !== undefined) {
            const current = await readStored(full.value, at);
            if (!current.ok) return current;
            if (
              (options.ifMatch !== undefined &&
                current.value?.etag !== options.ifMatch) ||
              (options.ifNoneMatch === "*" && current.value !== null)
            )
              return err(
                new StorageConflictError(
                  `${at} changed since it was read. Read it again and retry.`,
                ),
              );
          }
          const tmp = `${full.value}.${randomUUID()}${tmpSuffix}`;
          const written = await fromPromise(
            writeFile(tmp, text).then(() => rename(tmp, full.value)),
            failed("write", at),
          );
          if (!written.ok) {
            await rm(tmp, { force: true });
            return written;
          }
          return ok({
            etag: createHash("sha256").update(text).digest("base64url"),
          });
        },
      );
    },
    append: async (at, text) => {
      const full = locate(at);
      if (!full.ok) return full;
      return locked(full.value, at, () =>
        fromPromise(appendFile(full.value, text), failed("append to", at)),
      );
    },
    delete: async (at) => {
      const full = locate(at);
      if (!full.ok) return full;
      return locked(full.value, at, () =>
        fromPromise(rm(full.value, { force: true }), failed("delete", at)),
      );
    },
    list: async (prefix) => {
      const folder = locate(prefix.slice(0, prefix.lastIndexOf("/") + 1));
      if (!folder.ok) return folder;
      const entries = await fromPromise(
        readdir(folder.value, { recursive: true, withFileTypes: true }),
        (cause) => cause,
      );
      if (!entries.ok && codeOf(entries.error) === "ENOENT") return ok([]);
      if (!entries.ok) return err(failed("list", prefix)(entries.error));
      return ok(
        entries.value
          .filter(
            (entry) =>
              entry.isFile() &&
              !entry.name.endsWith(lockSuffix) &&
              !entry.name.endsWith(tmpSuffix),
          )
          .map((entry) =>
            relative(root, join(entry.parentPath, entry.name))
              .split(sep)
              .join("/"),
          )
          .filter((at) => at.startsWith(prefix))
          .toSorted(),
      );
    },
  };
  return {
    files,
    index: createFileIndex(files),
    transcripts: createFileTranscripts(files),
  };
};
