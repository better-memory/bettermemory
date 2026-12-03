import { z } from "zod";

import { type StorageError } from "../core/result/errors.ts";
import { ok, type Result } from "../core/result/result.ts";
import { parseRows } from "./_utils/parse-rows.ts";
import { type ResolvedStorage } from "./resolve-storage.ts";

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

export interface MigrateOptions {
  dryRun?: boolean | undefined;
}

export interface MigrationPlan {
  pending: Migration[];
  statements: string[];
}

export type Migrate = (
  options?: MigrateOptions,
) => Promise<Result<MigrationPlan, StorageError>>;

export interface MigratableStorage extends ResolvedStorage {
  migrate: Migrate;
}

export type RunSql = (sql: string) => Promise<Result<unknown[], StorageError>>;

const migrationsTable =
  "CREATE TABLE IF NOT EXISTS bettermemory_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)";

const selectApplied = "SELECT version FROM bettermemory_migrations";
const appliedSchema = z.object({ version: z.coerce.number() });

export const createMigrator = (
  runSql: RunSql,
  migrations: Migration[],
): { migrate: Migrate; ready: () => Promise<Result<void, StorageError>> } => {
  const apply: Migrate = async ({ dryRun = false } = {}) => {
    const selected = await runSql(selectApplied);
    const created =
      selected.ok || dryRun ? ok([]) : await runSql(migrationsTable);
    if (!created.ok) return created;
    const reselected =
      selected.ok || dryRun ? selected : await runSql(selectApplied);
    const applied = reselected.ok
      ? parseRows(appliedSchema, reselected.value)
      : dryRun
        ? ok([])
        : reselected;
    if (!applied.ok) return applied;
    const versions = new Set(applied.value.map(({ version }) => version));
    const pending = migrations.filter(({ version }) => !versions.has(version));
    const statements = pending.flatMap(({ version, name, statements }) => [
      ...statements,
      `INSERT INTO bettermemory_migrations (version, name) VALUES (${version}, '${name}') ON CONFLICT (version) DO NOTHING`,
    ]);
    if (dryRun)
      return ok({ pending, statements: [migrationsTable, ...statements] });
    for (const statement of statements) {
      const ran = await runSql(statement);
      if (!ran.ok) return ran;
    }
    return ok({ pending, statements });
  };
  const state: {
    ready?: Promise<Result<MigrationPlan, StorageError>> | undefined;
  } = {};
  return {
    migrate: (options) => {
      const applying = apply(options);
      if (options?.dryRun !== true) state.ready = applying;
      return applying;
    },
    ready: async () => {
      state.ready ??= apply();
      const applied = await state.ready;
      if (!applied.ok) {
        state.ready = undefined;
        return applied;
      }
      return ok(undefined);
    },
  };
};
