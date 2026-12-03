import { execFile } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { z } from "zod";

import { type StorageError } from "../../../core/result/errors.ts";
import { ok, type Result } from "../../../core/result/result.ts";
import { prismaExternalTables } from "../../../cli/generate/prisma-external-tables.ts";
import { generateOrmProject } from "../../_utils/generate-orm-project.ts";
import { type PrismaClientLike } from "../create-prisma-storage.ts";

const prismaBin = fileURLToPath(
  new URL("../../../../node_modules/.bin/prisma", import.meta.url),
);

interface GeneratedClient {
  PrismaClient: new (options: { adapter: unknown }) => PrismaClientLike;
}

const generatedSchema: z.ZodType<GeneratedClient> = z.object({
  PrismaClient: z.custom<GeneratedClient["PrismaClient"]>(
    (value) => typeof value === "function",
  ),
});

export const generatePrismaClient = async (
  dialect: "postgresql" | "sqlite",
  url: string,
): Promise<Result<GeneratedClient, Error | StorageError>> => {
  const folder = await generateOrmProject(
    ["--orm", "prisma", "--out", "schema.prisma"],
    {
      "schema.prisma": `generator client {\n  provider = "prisma-client"\n  output   = "./generated"\n}\n\ndatasource db {\n  provider = "${dialect}"\n}\n`,
      "prisma.config.ts": `export default ${JSON.stringify({
        schema: "schema.prisma",
        datasource: { url },
        ...(dialect === "sqlite"
          ? {
              experimental: { externalTables: true },
              tables: { external: prismaExternalTables },
            }
          : {}),
      })};\n`,
    },
  );
  if (!folder.ok) return folder;
  for (const args of [
    ["db", "push"],
    ["db", "execute", "--file", "bettermemory-migration.sql"],
    ["generate"],
    [
      "migrate",
      "diff",
      "--from-config-datasource",
      "--to-schema",
      "schema.prisma",
      "--exit-code",
    ],
  ])
    await promisify(execFile)(prismaBin, args, { cwd: folder.value });
  const imported: unknown = await import(
    join(folder.value, "generated", "client.ts")
  );
  return ok(generatedSchema.parse(imported));
};
