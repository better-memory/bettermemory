import { sqliteMigrations } from "../../storage/sqlite/sqlite-migrations.ts";

export const prismaExternalTables: string[] = sqliteMigrations
  .flatMap(({ statements }) => statements)
  .flatMap(
    (statement) =>
      /^CREATE VIRTUAL TABLE IF NOT EXISTS (\w+)/.exec(statement)?.slice(1) ??
      [],
  )
  .flatMap((table) =>
    ["", "_config", "_data", "_docsize", "_idx"].map(
      (suffix) => `${table}${suffix}`,
    ),
  );
