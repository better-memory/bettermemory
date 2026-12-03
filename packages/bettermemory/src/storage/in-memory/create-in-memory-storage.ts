import { StorageConflictError } from "../../core/result/errors.ts";
import { err, ok } from "../../core/result/result.ts";
import { createFileTranscripts } from "../../transcripts/file-transcripts/create-file-transcripts.ts";
import { createFileIndex } from "../file-index/create-file-index.ts";
import { type FileStore, type StoredFile } from "../file-store.ts";
import { type ResolvedStorage } from "../resolve-storage.ts";

export const inMemory = (): ResolvedStorage => {
  const stored = new Map<string, StoredFile>();
  const files: FileStore = {
    capabilities: { append: true, compareAndSwap: true },
    read: async (path) => {
      const file = stored.get(path);
      return ok(file === undefined ? null : { ...file });
    },
    write: async (path, text, options) => {
      const current = stored.get(path);
      if (options?.ifNoneMatch === "*" && current !== undefined)
        return err(new StorageConflictError(`${path} already exists.`));
      if (options?.ifMatch !== undefined && current?.etag !== options.ifMatch)
        return err(
          new StorageConflictError(
            `${path} changed since it was read. Read it again and retry.`,
          ),
        );
      const etag = crypto.randomUUID();
      stored.set(path, { text, etag });
      return ok({ etag });
    },
    append: async (path, text) => {
      stored.set(path, {
        text: (stored.get(path)?.text ?? "") + text,
        etag: crypto.randomUUID(),
      });
      return ok(undefined);
    },
    delete: async (path) => {
      stored.delete(path);
      return ok(undefined);
    },
    list: async (prefix) =>
      ok([...stored.keys()].filter((path) => path.startsWith(prefix)).sort()),
  };
  return {
    files,
    index: createFileIndex(),
    transcripts: createFileTranscripts(files),
  };
};
