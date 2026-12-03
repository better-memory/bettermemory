import { is, sql, type SQL } from "drizzle-orm";
import { PgDatabase, type PgQueryResultHKT } from "drizzle-orm/pg-core";
import { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import { z } from "zod";

import { type Logger } from "../../core/define-plugin.ts";
import {
  BetterMemoryConfigError,
  StorageError,
} from "../../core/result/errors.ts";
import {
  fromPromise,
  fromThrowable,
  ok,
  type Result,
} from "../../core/result/result.ts";
import { connectPostgres } from "../postgres/connect-postgres.ts";
import { createPostgresStores } from "../postgres/create-postgres-stores.ts";
import { detectPostgresExtensions } from "../postgres/detect-postgres-extensions.ts";
import { type ResolvedStorage } from "../resolve-storage.ts";
import { createSqliteStores } from "../sqlite/create-sqlite-stores.ts";
import { type SqliteValue } from "../sqlite/sqlite-connection.ts";

type DrizzleSchema = Record<string, unknown>;
type DrizzlePostgres = PgDatabase<PgQueryResultHKT, DrizzleSchema>;
type SyncDrizzleSqlite = BaseSQLiteDatabase<"sync", unknown, DrizzleSchema>;
type DrizzleSqlite =
  SyncDrizzleSqlite | BaseSQLiteDatabase<"async", unknown, DrizzleSchema>;

export type DrizzleDatabase = DrizzlePostgres | DrizzleSqlite;

export interface DrizzleStorageOptions {
  dialect: "pg" | "sqlite";
  logger?: Pick<Logger, "info">;
}

const executedSchema = z.union([
  z.array(z.unknown()),
  z.object({ rows: z.array(z.unknown()) }),
]);
const returnsRows = /^\s*(?:SELECT|WITH)\b|\bRETURNING\b/i;

const toStorageError = (cause: unknown) =>
  new StorageError(`Drizzle could not run a query: ${String(cause)}`, {
    cause,
  });

const sqliteStatement = (text: string, params: SqliteValue[]): SQL =>
  sql.join(
    text
      .split("?")
      .flatMap((part, at) =>
        at === 0 ? [sql.raw(part)] : [sql.param(params[at - 1]), sql.raw(part)],
      ),
  );

const runsSynchronously = (db: DrizzleSqlite): db is SyncDrizzleSqlite =>
  Array.isArray(db.all(sql.raw("SELECT 1")));

const connectDrizzleSqlite = (db: DrizzleSqlite): ResolvedStorage => {
  const synchronous = runsSynchronously(db);
  return createSqliteStores({
    query: (text, params = []) =>
      fromPromise(
        Promise.resolve().then(async () => {
          const statement = sqliteStatement(text, params);
          if (returnsRows.test(text)) return db.all(statement);
          await db.run(statement);
          return [];
        }),
        toStorageError,
      ),
    batch: async (statements): Promise<Result<void, StorageError>> => {
      if (synchronous)
        return fromThrowable(
          () =>
            db.transaction(
              (tx) => {
                for (const { sql: text, params } of statements)
                  tx.run(sqliteStatement(text, params));
              },
              { behavior: "immediate" },
            ),
          toStorageError,
        );
      const committed = await fromPromise(
        Promise.resolve(
          db.transaction(
            async (tx) => {
              for (const { sql: text, params } of statements)
                await tx.run(sqliteStatement(text, params));
            },
            { behavior: "immediate" },
          ),
        ),
        toStorageError,
      );
      if (!committed.ok) return committed;
      return ok(undefined);
    },
  });
};

const connectDrizzlePostgres = async (
  db: DrizzlePostgres,
  logger: Pick<Logger, "info">,
): Promise<ResolvedStorage> => {
  const client = {
    query: async (text: string, params: unknown[] = []) => {
      const executed = executedSchema.safeParse(
        await db.execute(
          sql.join(
            text
              .split(/\$(\d+)/)
              .map((part, at) =>
                at % 2 === 0
                  ? sql.raw(part)
                  : sql.param(params[Number(part) - 1]),
              ),
          ),
        ),
      );
      if (!executed.success) return Promise.reject(executed.error);
      return {
        rows: Array.isArray(executed.data) ? executed.data : executed.data.rows,
      };
    },
  };
  const extensions = await detectPostgresExtensions(client, {
    factory: "drizzleStorage()",
    logger,
  });
  return createPostgresStores(connectPostgres(client), extensions, logger);
};

export const drizzleStorage = async (
  db: DrizzleDatabase,
  { dialect, logger = console }: DrizzleStorageOptions,
): Promise<ResolvedStorage> => {
  if (dialect === "pg" && is(db, PgDatabase))
    return connectDrizzlePostgres(db, logger);
  if (dialect === "sqlite" && is(db, BaseSQLiteDatabase))
    return connectDrizzleSqlite(db);
  // oxlint-disable-next-line bettermemory/no-throw -- a dialect that does not match the database is misconfiguration, the one place bettermemory throws
  throw new BetterMemoryConfigError(
    `drizzleStorage() was given { dialect: "${dialect}" }, but db is not a Drizzle ${dialect === "pg" ? "Postgres" : "SQLite"} database. Pass the dialect of your drizzle() call: "pg" or "sqlite".`,
  );
};
