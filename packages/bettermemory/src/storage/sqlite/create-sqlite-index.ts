import { z } from "zod";

import { type StorageError } from "../../core/result/errors.ts";
import { ok, type Result } from "../../core/result/result.ts";
import { cosineSimilarity } from "../_utils/cosine-similarity.ts";
import { fuseHits } from "../_utils/fuse-hits.ts";
import { parseRows } from "../_utils/parse-rows.ts";
import { type Hit, type IndexStore } from "../index-store.ts";
import { type SqliteConnection } from "./sqlite-connection.ts";

const hitSchema = z.object({ id: z.string(), score: z.number() });
const vectorSchema = z.object({
  id: z.string(),
  vector: z.instanceof(Uint8Array),
});
const termTables = ["bettermemory_index_terms", "bettermemory_index_trigrams"];
const entryRowid =
  "SELECT rowid FROM bettermemory_index_entries WHERE collection = ? AND id = ?";

const keysMatch =
  "NOT EXISTS (SELECT 1 FROM json_each(?) AS wanted WHERE NOT EXISTS (SELECT 1 FROM json_each(entry.keys) AS have WHERE have.key = wanted.key AND have.value = wanted.value))";
const fuzzyShare = 0.5;

interface Scoped {
  fuzzy?: boolean | undefined;
  filter: string;
  limit: number;
}

export const createSqliteIndex = (sqlite: SqliteConnection): IndexStore => {
  const vectorFunctions: { loaded?: Promise<boolean> } = {};
  const rank = async (
    sql: string,
    params: (string | number | Uint8Array)[],
  ): Promise<Result<Hit[], StorageError>> => {
    const rows = await sqlite.query(sql, params);
    if (!rows.ok) return rows;
    return parseRows(hitSchema, rows.value);
  };
  const searchText = async (
    name: string,
    { text, fuzzy, filter, limit }: Scoped & { text: string },
  ): Promise<Result<Hit[], StorageError>> => {
    const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    if (words.length === 0) return ok([]);
    const trigrams = [
      ...new Set(
        words.flatMap((word) =>
          Array.from({ length: Math.max(0, [...word].length - 2) }, (_, at) =>
            [...word].slice(at, at + 3).join(""),
          ),
        ),
      ),
    ];
    if (fuzzy === true && trigrams.length > 0)
      return rank(
        `SELECT entry.id AS id, count(*) * 1.0 / ? AS score FROM (${trigrams.map(() => "SELECT rowid FROM bettermemory_index_trigrams WHERE bettermemory_index_trigrams MATCH ?").join(" UNION ALL ")}) AS found JOIN bettermemory_index_entries AS entry ON entry.rowid = found.rowid WHERE entry.collection = ? AND ${keysMatch} GROUP BY entry.rowid HAVING count(*) >= ? ORDER BY score DESC LIMIT ?`,
        [
          trigrams.length,
          ...trigrams.map((trigram) => `"${trigram}"`),
          name,
          filter,
          trigrams.length * fuzzyShare,
          limit,
        ],
      );
    return rank(
      `SELECT entry.id AS id, -bm25(bettermemory_index_terms) AS score FROM bettermemory_index_terms JOIN bettermemory_index_entries AS entry ON entry.rowid = bettermemory_index_terms.rowid WHERE bettermemory_index_terms MATCH ? AND entry.collection = ? AND ${keysMatch} ORDER BY score DESC LIMIT ?`,
      [words.map((word) => `"${word}"`).join(" OR "), name, filter, limit],
    );
  };
  const searchVector = async (
    name: string,
    vector: number[],
    { filter, limit }: Scoped,
  ): Promise<Result<Hit[], StorageError>> => {
    vectorFunctions.loaded ??= sqlite
      .query("SELECT vec_version() AS version")
      .then(({ ok: loaded }) => loaded);
    if (await vectorFunctions.loaded)
      return rank(
        `SELECT entry.id AS id, 1 - vec_distance_cosine(entry.vector, ?) AS score FROM bettermemory_index_entries AS entry WHERE entry.collection = ? AND entry.vector IS NOT NULL AND ${keysMatch} ORDER BY score DESC LIMIT ?`,
        [new Uint8Array(Float32Array.from(vector).buffer), name, filter, limit],
      );
    const rows = await sqlite.query(
      `SELECT entry.id AS id, entry.vector AS vector FROM bettermemory_index_entries AS entry WHERE entry.collection = ? AND entry.vector IS NOT NULL AND ${keysMatch}`,
      [name, filter],
    );
    if (!rows.ok) return rows;
    const stored = parseRows(vectorSchema, rows.value);
    if (!stored.ok) return stored;
    return ok(
      stored.value
        .map(({ id, vector: bytes }) => ({
          id,
          score: cosineSimilarity(vector, [
            ...new Float32Array(Uint8Array.from(bytes).buffer),
          ]),
        }))
        .toSorted((a, b) => b.score - a.score)
        .slice(0, limit),
    );
  };
  return {
    capabilities: { fulltext: true, bm25: true, fuzzy: true, vector: true },
    ensureCollection: async () => {
      const ready = await sqlite.query("SELECT 1");
      if (!ready.ok) return ready;
      return ok(undefined);
    },
    upsert: (name, docs) =>
      sqlite.batch(
        docs.flatMap(({ id, terms, vector, keys }) => [
          {
            sql: "INSERT INTO bettermemory_index_entries (collection, id, keys, vector) VALUES (?, ?, ?, ?) ON CONFLICT (collection, id) DO UPDATE SET keys = excluded.keys, vector = excluded.vector",
            params: [
              name,
              id,
              JSON.stringify(keys),
              vector === undefined
                ? null
                : new Uint8Array(Float32Array.from(vector).buffer),
            ],
          },
          ...termTables.flatMap((table) => [
            {
              sql: `DELETE FROM ${table} WHERE rowid = (${entryRowid})`,
              params: [name, id],
            },
            ...(terms === undefined
              ? []
              : [
                  {
                    sql: `INSERT INTO ${table} (rowid, terms) SELECT (${entryRowid}), ?`,
                    params: [name, id, terms],
                  },
                ]),
          ]),
        ]),
      ),
    delete: (name, ids) =>
      sqlite.batch(
        ids.flatMap((id) => [
          ...termTables.map((table) => ({
            sql: `DELETE FROM ${table} WHERE rowid = (${entryRowid})`,
            params: [name, id],
          })),
          {
            sql: "DELETE FROM bettermemory_index_entries WHERE collection = ? AND id = ?",
            params: [name, id],
          },
        ]),
      ),
    search: async (name, { text, vector, fuzzy, filter, limit = 10 }) => {
      const scoped = { fuzzy, filter: JSON.stringify(filter ?? {}), limit };
      const rankings = await Promise.all([
        ...(text === undefined ? [] : [searchText(name, { ...scoped, text })]),
        ...(vector === undefined ? [] : [searchVector(name, vector, scoped)]),
      ]);
      for (const ranked of rankings) if (!ranked.ok) return ranked;
      return ok(
        fuseHits(
          rankings.flatMap((ranked) => (ranked.ok ? [ranked.value] : [])),
          limit,
        ),
      );
    },
  };
};
