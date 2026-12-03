import MiniSearch from "minisearch";
import { z } from "zod";

import { StorageError } from "../../core/result/errors.ts";
import {
  err,
  fromThrowable,
  ok,
  type Result,
} from "../../core/result/result.ts";
import { indexFilePath } from "../../core/scope/scope-path.ts";
import { cosineSimilarity } from "../_utils/cosine-similarity.ts";
import { fuseHits } from "../_utils/fuse-hits.ts";
import { type FileStore } from "../file-store.ts";
import { type Hit, type IndexStore } from "../index-store.ts";

interface IndexedKeys {
  keys: Record<string, string>;
  vector?: number[] | undefined;
}

interface TextDoc {
  id: string;
  terms: string;
}

interface Collection {
  etag?: string | undefined;
  text: MiniSearch<TextDoc>;
  keysById: Map<string, IndexedKeys>;
}

const textOptions = { fields: ["terms"], storeFields: [] };

const savedCollectionSchema = z.object({
  text: z.string(),
  keysById: z.array(
    z.tuple([
      z.string(),
      z.object({
        keys: z.record(z.string(), z.string()),
        vector: z.array(z.number()).optional(),
      }),
    ]),
  ),
});

const attempts = 3;

export const createFileIndex = (files?: FileStore): IndexStore => {
  const collections = new Map<string, Collection>();
  const empty = (): Collection => ({
    text: new MiniSearch(textOptions),
    keysById: new Map(),
  });
  const load = async (
    name: string,
  ): Promise<Result<Collection, StorageError>> => {
    const cached = collections.get(name);
    if (files === undefined) {
      const collection = cached ?? empty();
      collections.set(name, collection);
      return ok(collection);
    }
    const stored = await files.read(indexFilePath(name));
    if (!stored.ok) return stored;
    if (stored.value === null) return ok(empty());
    if (cached?.etag === stored.value.etag) return ok(cached);
    const { text, etag } = stored.value;
    const unreadable = err(
      new StorageError(
        `${indexFilePath(name)} is not a readable index. Move it aside to start a new index; messages indexed before will not be found again until they are indexed again.`,
      ),
    );
    const saved = fromThrowable(
      () => savedCollectionSchema.parse(JSON.parse(text)),
      () => undefined,
    );
    if (!saved.ok) return unreadable;
    const restored = fromThrowable(
      () => MiniSearch.loadJSON<TextDoc>(saved.value.text, textOptions),
      () => undefined,
    );
    if (!restored.ok) return unreadable;
    const collection: Collection = {
      etag,
      text: restored.value,
      keysById: new Map(saved.value.keysById),
    };
    collections.set(name, collection);
    return ok(collection);
  };
  const mutate = async (
    name: string,
    change: (collection: Collection) => void,
    attemptsLeft = attempts,
  ): Promise<Result<void, StorageError>> => {
    const loaded = await load(name);
    if (!loaded.ok) return loaded;
    const collection = loaded.value;
    change(collection);
    if (files === undefined) return ok(undefined);
    const written = await files.write(
      indexFilePath(name),
      JSON.stringify({
        text: JSON.stringify(collection.text),
        keysById: [...collection.keysById],
      }),
      collection.etag === undefined
        ? { ifNoneMatch: "*" }
        : { ifMatch: collection.etag },
    );
    if (written.ok) {
      collections.set(name, { ...collection, etag: written.value.etag });
      return ok(undefined);
    }
    collections.delete(name);
    if (written.error._tag === "StorageConflictError" && attemptsLeft > 1)
      return mutate(name, change, attemptsLeft - 1);
    return err(
      new StorageError(written.error.message, { cause: written.error }),
    );
  };
  return {
    capabilities: { fulltext: true, bm25: true, fuzzy: true, vector: true },
    ensureCollection: async (name) => {
      const loaded = await load(name);
      if (!loaded.ok) return loaded;
      return ok(undefined);
    },
    upsert: (name, docs) =>
      mutate(name, ({ text, keysById }) => {
        for (const { id, terms, vector, keys } of docs) {
          if (text.has(id)) text.discard(id);
          if (terms !== undefined) text.add({ id, terms });
          keysById.set(id, { keys, vector });
        }
      }),
    delete: (name, ids) =>
      mutate(name, ({ text, keysById }) => {
        for (const id of ids) {
          if (text.has(id)) text.discard(id);
          keysById.delete(id);
        }
      }),
    search: async (name, query) => {
      const loaded = await load(name);
      if (!loaded.ok) return loaded;
      const { text, keysById } = loaded.value;
      const limit = query.limit ?? 10;
      const inFilter = (id: string): boolean => {
        const indexed = keysById.get(id);
        return (
          indexed !== undefined &&
          Object.entries(query.filter ?? {}).every(
            ([key, value]) => indexed.keys[key] === value,
          )
        );
      };
      const { vector } = query;
      const rankings: Hit[][] = [
        ...(query.text === undefined
          ? []
          : [
              text
                .search(query.text, {
                  fuzzy: query.fuzzy === true ? 0.2 : false,
                  prefix: query.fuzzy === true,
                  filter: (found) => inFilter(String(found.id)),
                })
                .map((found) => ({ id: String(found.id), score: found.score })),
            ]),
        ...(vector === undefined
          ? []
          : [
              [...keysById]
                .flatMap(([id, indexed]) =>
                  indexed.vector === undefined || !inFilter(id)
                    ? []
                    : [
                        {
                          id,
                          score: cosineSimilarity(vector, indexed.vector),
                        },
                      ],
                )
                .toSorted((a, b) => b.score - a.score),
            ]),
      ];
      return ok(fuseHits(rankings, limit));
    },
  };
};
