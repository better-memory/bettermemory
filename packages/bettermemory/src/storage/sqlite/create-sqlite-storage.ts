import { createMigrator, type MigratableStorage } from "../create-migrator.ts";
import { connectSqlite, type SqliteDatabase } from "./_utils/connect-sqlite.ts";
import { createSqliteStores } from "./create-sqlite-stores.ts";
import { sqliteMigrations } from "./sqlite-migrations.ts";

export type { SqliteDatabase } from "./_utils/connect-sqlite.ts";

export const sqlite = (db: SqliteDatabase): MigratableStorage => {
  const connection = connectSqlite(db);
  const migrator = createMigrator(
    (sql) => connection.query(sql),
    sqliteMigrations,
  );
  return {
    ...createSqliteStores({
      query: async (sql, params) => {
        const ready = await migrator.ready();
        if (!ready.ok) return ready;
        return connection.query(sql, params);
      },
      batch: async (statements) => {
        const ready = await migrator.ready();
        if (!ready.ok) return ready;
        return connection.batch(statements);
      },
    }),
    migrate: migrator.migrate,
  };
};
