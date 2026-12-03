import {
  type StorageConflictError,
  type StorageError,
} from "../core/result/errors.ts";
import { type Result } from "../core/result/result.ts";
import { type ScopedPath } from "../core/scope/scope-path.ts";

export interface StoredFile {
  text: string;
  etag: string;
}

// A backend without compareAndSwap returns StorageError when either option is set.
export interface WriteOptions {
  ifMatch?: string;
  ifNoneMatch?: "*";
}

export interface FileStore {
  read(path: ScopedPath): Promise<Result<StoredFile | null, StorageError>>;
  write(
    path: ScopedPath,
    text: string,
    options?: WriteOptions,
  ): Promise<Result<{ etag: string }, StorageError | StorageConflictError>>;
  append?(path: ScopedPath, text: string): Promise<Result<void, StorageError>>;
  delete(path: ScopedPath): Promise<Result<void, StorageError>>;
  list(prefix: ScopedPath): Promise<Result<string[], StorageError>>;
  capabilities: { append: boolean; compareAndSwap: boolean };
}
