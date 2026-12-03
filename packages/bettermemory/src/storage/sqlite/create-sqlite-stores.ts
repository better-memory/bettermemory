import { type ResolvedStorage } from "../resolve-storage.ts";
import { createSqliteFiles } from "./create-sqlite-files.ts";
import { createSqliteIndex } from "./create-sqlite-index.ts";
import { createSqliteTranscripts } from "./create-sqlite-transcripts.ts";
import { type SqliteConnection } from "./sqlite-connection.ts";

export const createSqliteStores = (
  connection: SqliteConnection,
): ResolvedStorage => ({
  files: createSqliteFiles(connection),
  index: createSqliteIndex(connection),
  transcripts: createSqliteTranscripts(connection),
});
