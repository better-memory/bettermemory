import { type StorageError } from "../core/result/errors.ts";
import { type Result } from "../core/result/result.ts";

export interface CollectionSpec {
  vectorDimensions?: number;
}

export interface IndexDoc {
  id: string;
  terms?: string | undefined;
  vector?: number[] | undefined;
  keys: Record<string, string>;
}

export interface IndexQuery {
  text?: string | undefined;
  vector?: number[] | undefined;
  fuzzy?: boolean | undefined;
  filter?: Record<string, string> | undefined;
  limit?: number | undefined;
}

export interface Hit {
  id: string;
  score: number;
}

export interface IndexCapabilities {
  fulltext: boolean;
  bm25: boolean;
  fuzzy: boolean;
  vector: boolean;
}

export interface IndexStore {
  ensureCollection(
    name: string,
    spec?: CollectionSpec,
  ): Promise<Result<void, StorageError>>;
  upsert(name: string, docs: IndexDoc[]): Promise<Result<void, StorageError>>;
  delete(name: string, ids: string[]): Promise<Result<void, StorageError>>;
  search(name: string, query: IndexQuery): Promise<Result<Hit[], StorageError>>;
  capabilities: IndexCapabilities;
}
