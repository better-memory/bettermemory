import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";

import { InvalidInputError, StorageError } from "../../core/result/errors.ts";
import { err, fromPromise, ok, type Result } from "../../core/result/result.ts";
import { drizzleSchema } from "./drizzle-schema.ts";
import { ormMigrationSql, type SqlEngine } from "./orm-migration-sql.ts";
import { prismaExternalTables } from "./prisma-external-tables.ts";
import { prismaSchema } from "./prisma-schema.ts";

export interface GenerateOptions {
  orm?: string | undefined;
  dialect?: string | undefined;
  out?: string | undefined;
}

const engines: Record<string, Record<string, SqlEngine>> = {
  drizzle: { pg: "postgres", sqlite: "sqlite" },
  prisma: { postgresql: "postgres", sqlite: "sqlite" },
};

const migrationFile = "bettermemory-migration.sql";
const generatedModels = /\/\/ bettermemory:start[\s\S]*?\/\/ bettermemory:end/;

const writeProjectFile = async (
  path: string,
  text: string,
): Promise<Result<void, StorageError>> =>
  fromPromise(
    mkdir(dirname(path), { recursive: true }).then(() => writeFile(path, text)),
    (cause) =>
      new StorageError(`Could not write ${path}: ${String(cause)}`, { cause }),
  );

export const runGenerate = async (
  { orm, dialect, out }: GenerateOptions,
  cwd: string,
): Promise<Result<string, InvalidInputError | StorageError>> => {
  const dialects = engines[orm ?? ""];
  if (dialects === undefined)
    return err(
      new InvalidInputError(
        `generate needs --orm drizzle or --orm prisma${orm === undefined ? "" : `, not "${orm}"`}.`,
      ),
    );
  const dialectNames = Object.keys(dialects).join(" or ");
  const target = resolve(
    cwd,
    out ??
      (orm === "drizzle" ? "bettermemory-schema.ts" : "prisma/schema.prisma"),
  );
  const shown = relative(cwd, target);
  const existing =
    orm === "prisma"
      ? await fromPromise(readFile(target, "utf8"), () => undefined)
      : undefined;
  const schema = existing?.ok === true ? existing.value : undefined;
  const chosen = dialect ?? /provider\s*=\s*"(\w+)"/.exec(schema ?? "")?.[1];
  const engine = dialects[chosen ?? ""];
  if (engine === undefined)
    return err(
      new InvalidInputError(
        chosen === undefined
          ? `generate --orm ${orm} needs --dialect ${dialectNames}.`
          : `--orm ${orm} supports --dialect ${dialectNames}, not "${chosen}".`,
      ),
    );
  const migrationPath = join(dirname(target), migrationFile);
  const shownMigration = relative(cwd, migrationPath);
  const usage = `Then: storage: await ${orm}Storage(${orm === "drizzle" ? "db" : "prisma"}, { dialect: "${chosen}" }).`;
  if (orm === "prisma" && schema === undefined)
    return ok(
      `${shown} does not exist, so here are the models to add to your schema.prisma, and the SQL to run after the migration that creates them.\n\n${prismaSchema(engine)}\n\n${ormMigrationSql(engine, "prisma")}`,
    );
  const written =
    orm === "drizzle"
      ? await writeProjectFile(target, drizzleSchema(engine))
      : await writeProjectFile(
          target,
          schema !== undefined && generatedModels.test(schema)
            ? schema.replace(generatedModels, () => prismaSchema(engine))
            : `${(schema ?? "").trimEnd()}\n\n${prismaSchema(engine)}\n`,
        );
  if (!written.ok) return written;
  const migrated = await writeProjectFile(
    migrationPath,
    `${ormMigrationSql(engine, orm === "drizzle" ? "drizzle" : "prisma")}\n`,
  );
  if (!migrated.ok) return migrated;
  return ok(
    orm === "drizzle"
      ? `Wrote ${shown} and ${shownMigration}.\nNext: export the tables from your Drizzle schema (export * from "./${basename(shown, ".ts")}"), run drizzle-kit generate, then drizzle-kit generate --custom --name=bettermemory, paste ${shownMigration} into the new migration, and run drizzle-kit migrate.\n${usage}`
      : `Added the bettermemory models to ${shown} and wrote ${shownMigration}.\nNext: run prisma migrate dev --create-only --name bettermemory, paste ${shownMigration} at the end of the new migration.sql, then run prisma migrate dev.\n${engine === "sqlite" ? `So that Prisma leaves the FTS5 tables alone, add to prisma.config.ts: experimental: { externalTables: true }, tables: { external: ${JSON.stringify(prismaExternalTables)} }.\n` : ""}${usage}`,
  );
};
