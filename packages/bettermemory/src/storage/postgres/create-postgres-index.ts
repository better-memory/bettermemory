import { z } from "zod";

import { type Logger } from "../../core/define-plugin.ts";
import { type StorageError } from "../../core/result/errors.ts";
import { ok, type Result } from "../../core/result/result.ts";
import { parseSessionIds } from "../../core/scope/parse-session-ids.ts";
import { transcriptFolder } from "../../core/scope/scope-path.ts";
import { cosineSimilarity } from "../_utils/cosine-similarity.ts";
import { fuseHits } from "../_utils/fuse-hits.ts";
import { parseRows } from "../_utils/parse-rows.ts";
import { type Hit, type IndexStore } from "../index-store.ts";
import { type PostgresConnection } from "./connect-postgres.ts";

export interface PostgresIndexOptions {
  trigrams: boolean;
  vectors: boolean;
  bm25: boolean;
  logger: Pick<Logger, "info">;
}

interface Scoped {
  fuzzy?: boolean | undefined;
  filter: string;
  limit: number;
}

const hitSchema = z.object({ id: z.string(), score: z.number() });
const vectorSchema = z.object({ id: z.string(), vector: z.array(z.number()) });
const upsertedSchema = z.object({ copied: z.boolean() });

const sources = [
  { table: "bettermemory_messages", key: "position", link: "message_position" },
  { table: "bettermemory_files", key: "path", link: "file_path" },
];

const inScope = "collection = $2 AND keys @> $3::text::jsonb";
const fuzzyShare = 0.5;

export const createPostgresIndex = (
  postgres: PostgresConnection,
  { trigrams, vectors, bm25, logger }: PostgresIndexOptions,
): IndexStore => {
  const loggedCollections = new Set<string>();
  const rank = async (
    sql: string,
    params: unknown[],
  ): Promise<Result<Hit[], StorageError>> => {
    const rows = await postgres.query(sql, params);
    if (!rows.ok) return rows;
    return parseRows(hitSchema, rows.value);
  };
  const searchText = async (
    name: string,
    { text, fuzzy, filter, limit }: Scoped & { text: string },
  ): Promise<Result<Hit[], StorageError>[]> =>
    fuzzy === true && trigrams
      ? [
          await rank(
            `SELECT id, score FROM (SELECT id, (SELECT count(*) FROM unnest(show_trgm($1::text)) AS wanted WHERE wanted = ANY(trigrams))::float8 / greatest(cardinality(show_trgm($1::text)), 1) AS score FROM bettermemory_index_entries WHERE ${inScope} AND trigrams && show_trgm($1::text)) AS found WHERE score >= ${fuzzyShare} ORDER BY score DESC LIMIT $4`,
            [text, name, filter, limit],
          ),
        ]
      : Promise.all([
          rank(
            `SELECT id, ts_rank_cd(terms, query)::float8 AS score FROM bettermemory_index_entries, CAST(replace(plainto_tsquery('english', $1::text)::text, '&', '|') AS tsquery) AS query WHERE ${inScope} AND terms @@ query ORDER BY score DESC LIMIT $4`,
            [text, name, filter, limit],
          ),
          ...(bm25 ? sources : []).map(({ table, key, link }) =>
            rank(
              `WITH ranked AS MATERIALIZED (SELECT ${key}, pdb.score(${key})::float8 AS score FROM ${table} WHERE text ||| $1::text) SELECT entry.id, ranked.score FROM ranked JOIN bettermemory_index_entries AS entry ON entry.${link} = ranked.${key} WHERE ${inScope} ORDER BY ranked.score DESC LIMIT $4`,
              [text, name, filter, limit],
            ),
          ),
        ]);
  const searchVector = async (
    name: string,
    vector: number[],
    { filter, limit }: Scoped,
  ): Promise<Result<Hit[], StorageError>> => {
    if (vectors)
      return rank(
        `SELECT id, 1 - (vector::vector <=> $1::text::vector) AS score FROM bettermemory_index_entries WHERE ${inScope} AND vector IS NOT NULL ORDER BY score DESC LIMIT $4`,
        [JSON.stringify(vector), name, filter, limit],
      );
    const rows = await postgres.query(
      "SELECT id, to_jsonb(vector) AS vector FROM bettermemory_index_entries WHERE collection = $1 AND keys @> $2::text::jsonb AND vector IS NOT NULL",
      [name, filter],
    );
    if (!rows.ok) return rows;
    const stored = parseRows(vectorSchema, rows.value);
    if (!stored.ok) return stored;
    return ok(
      stored.value
        .map(({ id, vector: storedVector }) => ({
          id,
          score: cosineSimilarity(vector, storedVector),
        }))
        .toSorted((a, b) => b.score - a.score)
        .slice(0, limit),
    );
  };
  return {
    capabilities: {
      fulltext: true,
      bm25,
      fuzzy: trigrams,
      vector: true,
    },
    ensureCollection: async () => {
      const ready = await postgres.query("SELECT 1");
      if (!ready.ok) return ready;
      return ok(undefined);
    },
    upsert: async (name, docs) => {
      for (const { id, terms, vector, keys } of docs) {
        const session = parseSessionIds({
          sessionId: keys.sessionId,
          userId: keys.userId === "" ? undefined : keys.userId,
          groupId: keys.groupId === "" ? undefined : keys.groupId,
        });
        const linkedRow = bm25
          ? `(SELECT
               (SELECT position FROM bettermemory_messages WHERE owner = $6::text AND session_id = $7::text AND text = $4::text LIMIT 1) AS message_position,
               (SELECT path FROM bettermemory_files WHERE left(path, length($8::text)) = $8::text AND text = $4::text LIMIT 1) AS file_path)`
          : "(SELECT NULL::bigint AS message_position, NULL::text AS file_path)";
        const upserted = await postgres.query(
          `INSERT INTO bettermemory_index_entries (collection, id, keys, terms, trigrams, vector, message_position, file_path)
           SELECT $1, $2, $3::text::jsonb,
             CASE WHEN linked.message_position IS NULL AND linked.file_path IS NULL THEN to_tsvector('english', $4::text) END,
             ${trigrams ? "show_trgm($4::text)" : "NULL"}, $5::text::float8[], linked.message_position, linked.file_path
           FROM ${linkedRow} AS linked
           ON CONFLICT (collection, id) DO UPDATE SET keys = excluded.keys, terms = excluded.terms, trigrams = excluded.trigrams, vector = excluded.vector, message_position = excluded.message_position, file_path = excluded.file_path
           RETURNING terms IS NOT NULL AS copied`,
          [
            name,
            id,
            JSON.stringify(keys),
            terms ?? null,
            vector === undefined ? null : `{${vector.join(",")}}`,
            ...(bm25
              ? [
                  session.ok ? transcriptFolder(session.value) : null,
                  session.ok ? session.value.sessionId : null,
                  keys.scope ?? null,
                ]
              : []),
          ],
        );
        if (!upserted.ok) return upserted;
        const stored = parseRows(upsertedSchema, upserted.value);
        if (!stored.ok) return stored;
        if (
          bm25 &&
          stored.value.some(({ copied }) => copied) &&
          !loggedCollections.has(name)
        ) {
          loggedCollections.add(name);
          logger.info(
            `bettermemory: postgres() ranks the "${name}" index with ts_rank_cd, not BM25. Its text is not a whole row of bettermemory_messages or bettermemory_files in the same scope (a transcript from a harness source, or a file split into passages, for example), and a BM25 index would need a copy of it.`,
          );
        }
      }
      return ok(undefined);
    },
    delete: async (name, ids) => {
      const deleted = await postgres.query(
        "DELETE FROM bettermemory_index_entries WHERE collection = $1 AND id = ANY($2::text[])",
        [name, ids],
      );
      if (!deleted.ok) return deleted;
      return ok(undefined);
    },
    search: async (name, { text, vector, fuzzy, filter, limit = 10 }) => {
      const scoped = { fuzzy, filter: JSON.stringify(filter ?? {}), limit };
      const rankings = [
        ...(text === undefined
          ? []
          : await searchText(name, { ...scoped, text })),
        ...(vector === undefined
          ? []
          : [await searchVector(name, vector, scoped)]),
      ];
      for (const ranked of rankings) if (!ranked.ok) return ranked;
      return ok(
        fuseHits(
          rankings.flatMap((ranked) =>
            ranked.ok && ranked.value.length > 0 ? [ranked.value] : [],
          ),
          limit,
        ),
      );
    },
  };
};
