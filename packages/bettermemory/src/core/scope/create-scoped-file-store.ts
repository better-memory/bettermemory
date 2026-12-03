import {
  type InvalidInputError,
  type StorageConflictError,
  type StorageError,
} from "../result/errors.ts";
import { ok, type Result } from "../result/result.ts";
import {
  type FileStore,
  type StoredFile,
  type WriteOptions,
} from "../../storage/file-store.ts";
import {
  scopeListPrefix,
  scopePath,
  type ScopedPath,
  type ScopeRoot,
} from "./scope-path.ts";

type ScopedResult<T, E = never> = Promise<
  Result<T, E | StorageError | InvalidInputError>
>;

export interface ScopedFileStore {
  read(path: string): ScopedResult<StoredFile | null>;
  write(
    path: string,
    text: string,
    options?: WriteOptions,
  ): ScopedResult<{ etag: string }, StorageConflictError>;
  append?(path: string, text: string): ScopedResult<void>;
  delete(path: string): ScopedResult<void>;
  list(prefix?: string): ScopedResult<string[]>;
  capabilities: FileStore["capabilities"];
}

export const createScopedFileStore = (
  files: FileStore,
  root: ScopeRoot,
): ScopedFileStore => {
  const inScope = async <T, E>(
    path: string,
    run: (scoped: ScopedPath) => Promise<Result<T, E>>,
  ): Promise<Result<T, E | InvalidInputError>> => {
    const scoped = scopePath(root, path);
    if (!scoped.ok) return scoped;
    return run(scoped.value);
  };
  const { append } = files;
  return {
    capabilities: files.capabilities,
    read: (path) => inScope(path, (scoped) => files.read(scoped)),
    write: (path, text, options) =>
      inScope(path, (scoped) => files.write(scoped, text, options)),
    ...(append === undefined
      ? {}
      : {
          append: (path: string, text: string) =>
            inScope(path, (scoped) => append.call(files, scoped, text)),
        }),
    delete: (path) => inScope(path, (scoped) => files.delete(scoped)),
    list: async (prefix = "") => {
      const scoped = scopeListPrefix(root, prefix);
      if (!scoped.ok) return scoped;
      const listed = await files.list(scoped.value);
      if (!listed.ok) return listed;
      return ok(
        listed.value
          .map((path) => path.slice(root.length))
          .filter((path) => scopePath(root, path).ok),
      );
    },
  };
};
