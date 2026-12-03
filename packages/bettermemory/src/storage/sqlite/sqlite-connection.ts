import { type StorageError } from "../../core/result/errors.ts";
import { type Result } from "../../core/result/result.ts";

export type SqliteValue = string | number | bigint | Uint8Array | null;

interface SqliteStatement {
  sql: string;
  params: SqliteValue[];
}

export interface SqliteConnection {
  query(
    sql: string,
    params?: SqliteValue[],
  ): Promise<Result<unknown[], StorageError>>;
  batch(statements: SqliteStatement[]): Promise<Result<void, StorageError>>;
}
