import { StorageError } from "../../core/result/errors.ts";
import { fromPromise, ok, type Result } from "../../core/result/result.ts";

export interface PostgresClient {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
}

export interface PostgresConnection {
  query(
    sql: string,
    params?: unknown[],
  ): Promise<Result<unknown[], StorageError>>;
}

export const connectPostgres = (client: PostgresClient): PostgresConnection => {
  const queue: { tail: Promise<unknown> } = { tail: Promise.resolve() };
  return {
    query: async (sql, params = []) => {
      const queued = queue.tail.then(() =>
        fromPromise(
          client.query(sql, params),
          (cause) =>
            new StorageError(
              `Postgres could not run a query: ${String(cause)}`,
              { cause },
            ),
        ),
      );
      queue.tail = queued;
      const ran = await queued;
      if (!ran.ok) return ran;
      return ok(ran.value.rows);
    },
  };
};
