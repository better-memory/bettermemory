import { type Logger } from "../../core/define-plugin.ts";
import { type ResolvedStorage } from "../resolve-storage.ts";
import { type PostgresConnection } from "./connect-postgres.ts";
import { createPostgresFiles } from "./create-postgres-files.ts";
import { createPostgresIndex } from "./create-postgres-index.ts";
import { createPostgresTranscripts } from "./create-postgres-transcripts.ts";
import { type PostgresExtensions } from "./detect-postgres-extensions.ts";

export const createPostgresStores = (
  connection: PostgresConnection,
  { pgSearch, trigrams, vectors }: PostgresExtensions,
  logger: Pick<Logger, "info">,
): ResolvedStorage => ({
  files: createPostgresFiles(connection),
  index: createPostgresIndex(connection, {
    trigrams,
    vectors,
    bm25: pgSearch,
    logger,
  }),
  transcripts: createPostgresTranscripts(connection),
});
