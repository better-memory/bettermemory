import {
  type Hit,
  type IndexDoc,
  type IndexQuery,
  type IndexStore,
} from "../../storage/index-store.ts";
import { type StorageError } from "../result/errors.ts";
import { ok, type Result } from "../result/result.ts";
import { type ScopeRoot } from "./scope-path.ts";

export interface ScopedIndexStore {
  ensureCollection: IndexStore["ensureCollection"];
  upsert(name: string, docs: IndexDoc[]): Promise<Result<void, StorageError>>;
  delete(name: string, ids: string[]): Promise<Result<void, StorageError>>;
  search(name: string, query: IndexQuery): Promise<Result<Hit[], StorageError>>;
  capabilities: IndexStore["capabilities"];
}

export const createScopedIndexStore = (
  index: IndexStore,
  root: ScopeRoot,
  pluginId: string,
): ScopedIndexStore => ({
  capabilities: index.capabilities,
  ensureCollection: (name, spec) =>
    index.ensureCollection(`${pluginId}/${name}`, spec),
  upsert: (name, docs) =>
    index.upsert(
      `${pluginId}/${name}`,
      docs.map((indexed) => ({
        ...indexed,
        id: `${root}${indexed.id}`,
        keys: { ...indexed.keys, scope: root },
      })),
    ),
  delete: (name, ids) =>
    index.delete(
      `${pluginId}/${name}`,
      ids.map((id) => `${root}${id}`),
    ),
  search: async (name, query) => {
    const ranked = await index.search(`${pluginId}/${name}`, {
      ...query,
      filter: { ...query.filter, scope: root },
    });
    if (!ranked.ok) return ranked;
    return ok(
      ranked.value.map(({ id, score }) => ({
        id: id.slice(root.length),
        score,
      })),
    );
  },
});
