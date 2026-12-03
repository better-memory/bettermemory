import { z } from "zod";

import { type Logger } from "../../core/define-plugin.ts";
import { StorageError } from "../../core/result/errors.ts";
import { fromPromise, ok } from "../../core/result/result.ts";
import { connectPostgres } from "../postgres/connect-postgres.ts";
import { createPostgresStores } from "../postgres/create-postgres-stores.ts";
import { detectPostgresExtensions } from "../postgres/detect-postgres-extensions.ts";
import { type ResolvedStorage } from "../resolve-storage.ts";
import { createSqliteStores } from "../sqlite/create-sqlite-stores.ts";

export interface PrismaClientLike {
  $queryRawUnsafe(query: string, ...values: unknown[]): PromiseLike<unknown>;
  $executeRawUnsafe(query: string, ...values: unknown[]): PromiseLike<number>;
  $transaction(queries: PromiseLike<unknown>[]): PromiseLike<unknown[]>;
}

export interface PrismaStorageOptions {
  dialect: "postgresql" | "sqlite";
  logger?: Pick<Logger, "info">;
}

const rowsSchema = z.array(z.unknown());

const toStorageError = (cause: unknown) =>
  new StorageError(`Prisma could not run a query: ${String(cause)}`, {
    cause,
  });

export const prismaStorage = async (
  prisma: PrismaClientLike,
  { dialect, logger = console }: PrismaStorageOptions,
): Promise<ResolvedStorage> => {
  const query = async (text: string, params: unknown[] = []) =>
    rowsSchema.parse(await prisma.$queryRawUnsafe(text, ...params));
  if (dialect === "sqlite")
    return createSqliteStores({
      query: (text, params) => fromPromise(query(text, params), toStorageError),
      batch: async (statements) => {
        const committed = await fromPromise(
          Promise.resolve(
            prisma.$transaction(
              statements.map(({ sql, params }) =>
                prisma.$executeRawUnsafe(sql, ...params),
              ),
            ),
          ),
          toStorageError,
        );
        if (!committed.ok) return committed;
        return ok(undefined);
      },
    });
  const client = {
    query: async (text: string, params?: unknown[]) => ({
      rows: await query(text, params),
    }),
  };
  const extensions = await detectPostgresExtensions(client, {
    factory: "prismaStorage()",
    logger,
  });
  return createPostgresStores(connectPostgres(client), extensions, logger);
};
