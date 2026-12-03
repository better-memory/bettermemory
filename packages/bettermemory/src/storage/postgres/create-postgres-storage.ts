import { type Logger } from "../../core/define-plugin.ts";
import { createMigrator, type MigratableStorage } from "../create-migrator.ts";
import { connectPostgres, type PostgresClient } from "./connect-postgres.ts";
import { createPostgresStores } from "./create-postgres-stores.ts";
import { detectPostgresExtensions } from "./detect-postgres-extensions.ts";
import { postgresMigrations } from "./postgres-migrations.ts";

export type { PostgresClient } from "./connect-postgres.ts";

export interface PostgresOptions {
  logger?: Pick<Logger, "info">;
}

export const postgres = async (
  client: PostgresClient,
  { logger = console }: PostgresOptions = {},
): Promise<MigratableStorage> => {
  const extensions = await detectPostgresExtensions(client, {
    factory: "postgres()",
    logger,
  });
  const connection = connectPostgres(client);
  const migrator = createMigrator(
    (sql) => connection.query(sql),
    postgresMigrations(extensions),
  );
  return {
    ...createPostgresStores(
      {
        query: async (sql, params) => {
          const ready = await migrator.ready();
          if (!ready.ok) return ready;
          return connection.query(sql, params);
        },
      },
      extensions,
      logger,
    ),
    migrate: migrator.migrate,
  };
};
