import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  generateDrizzleJson,
  generateMigration,
  generateSQLiteDrizzleJson,
  generateSQLiteMigration,
} from "drizzle-kit/api";
import { z } from "zod";

import { type StorageError } from "../../../core/result/errors.ts";
import { ok, type Result } from "../../../core/result/result.ts";
import { generateOrmProject } from "../../_utils/generate-orm-project.ts";

export const generateDrizzleSql = async (
  dialect: "pg" | "sqlite",
): Promise<Result<string[], Error | StorageError>> => {
  const folder = await generateOrmProject([
    "--orm",
    "drizzle",
    "--dialect",
    dialect,
  ]);
  if (!folder.ok) return folder;
  const imported: unknown = await import(
    join(folder.value, "bettermemory-schema.ts")
  );
  const tables = z.record(z.string(), z.unknown()).parse(imported);
  const statements =
    dialect === "sqlite"
      ? await generateSQLiteMigration(
          await generateSQLiteDrizzleJson({}),
          await generateSQLiteDrizzleJson(tables),
        )
      : await generateMigration(
          generateDrizzleJson({}),
          generateDrizzleJson(tables),
        );
  return ok([
    ...statements,
    await readFile(join(folder.value, "bettermemory-migration.sql"), "utf8"),
  ]);
};
