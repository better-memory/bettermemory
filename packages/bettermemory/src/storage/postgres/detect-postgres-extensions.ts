import { z } from "zod";

import { type Logger } from "../../core/define-plugin.ts";
import { BetterMemoryConfigError } from "../../core/result/errors.ts";
import { fromPromise } from "../../core/result/result.ts";
import { type PostgresClient } from "./connect-postgres.ts";

export interface PostgresExtensions {
  pgSearch: boolean;
  trigrams: boolean;
  vectors: boolean;
}

const extensionsSchema = z.array(z.object({ extname: z.string() }));

export const detectPostgresExtensions = async (
  client: PostgresClient,
  { factory, logger }: { factory: string; logger: Pick<Logger, "info"> },
): Promise<PostgresExtensions> => {
  const installed = await fromPromise(
    client.query("SELECT extname FROM pg_extension"),
    (cause) => cause,
  );
  const parsed = extensionsSchema.safeParse(
    installed.ok ? installed.value.rows : undefined,
  );
  if (!parsed.success)
    // oxlint-disable-next-line bettermemory/no-throw -- an unreachable database is misconfiguration, the one place bettermemory throws
    throw new BetterMemoryConfigError(
      `${factory} could not list the database's extensions, so the database is unreachable or the client does not return { rows }: ${String(installed.ok ? parsed.error : installed.error)}`,
      { cause: installed.ok ? parsed.error : installed.error },
    );
  const extensions = new Set(parsed.data.map(({ extname }) => extname));
  const pgSearch = extensions.has("pg_search");
  if (!pgSearch)
    logger.info(
      `bettermemory: ${factory} ranks text search with ts_rank_cd, which is not BM25, so its index reports bm25: false. Install pg_search (ParadeDB) for BM25.${extensions.has("pg_textsearch") ? " pg_textsearch is installed, but bettermemory supports only pg_search for BM25." : ""}`,
    );
  return {
    pgSearch,
    trigrams: extensions.has("pg_trgm"),
    vectors: extensions.has("vector"),
  };
};
