import { StorageError } from "../../../core/result/errors.ts";
import { fromThrowable, ok } from "../../../core/result/result.ts";
import {
  type SqliteConnection,
  type SqliteValue,
} from "../sqlite-connection.ts";

interface PreparedStatement {
  all(...params: SqliteValue[]): unknown[];
  run(...params: SqliteValue[]): unknown;
  readonly reader?: boolean;
}

export interface SqliteDatabase {
  prepare(sql: string): PreparedStatement;
}

export const connectSqlite = (db: SqliteDatabase): SqliteConnection => {
  const run = (sql: string, params: SqliteValue[] = []) =>
    fromThrowable(
      () => {
        const statement = db.prepare(sql);
        if (statement.reader !== false) return statement.all(...params);
        statement.run(...params);
        return [];
      },
      (cause) =>
        new StorageError(`SQLite could not run a query: ${String(cause)}`, {
          cause,
        }),
    );
  return {
    query: async (sql, params) => run(sql, params),
    batch: async (statements) => {
      const begun = run("BEGIN IMMEDIATE");
      if (!begun.ok) return begun;
      for (const { sql, params } of statements) {
        const ran = run(sql, params);
        if (!ran.ok) {
          const rolledBack = run("ROLLBACK");
          return rolledBack.ok ? ran : rolledBack;
        }
      }
      const committed = run("COMMIT");
      if (!committed.ok) return committed;
      return ok(undefined);
    },
  };
};
