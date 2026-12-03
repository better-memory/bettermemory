import { execFile } from "node:child_process";
import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";

import { type Result } from "../../core/result/result.ts";
import { generateOrmProject } from "../../storage/_utils/generate-orm-project.ts";
import { runCli } from "../run-cli.ts";

const run = promisify(execFile);
const prismaBin = fileURLToPath(
  new URL("../../../node_modules/.bin/prisma", import.meta.url),
);
const drizzleKitBin = fileURLToPath(
  new URL("../../../node_modules/.bin/drizzle-kit", import.meta.url),
);

const folderOf = (generated: Result<string, Error>) => {
  if (!generated.ok) throw generated.error;
  return generated.value;
};

const prismaProject = (dialect: string) => ({
  "schema.prisma": `generator client {\n  provider = "prisma-client"\n  output   = "./generated"\n}\n\ndatasource db {\n  provider = "${dialect}"\n}\n`,
});

describe("bettermemory generate --orm drizzle", () => {
  it.each(["pg", "sqlite"])(
    "writes a %s schema that compiles, and the SQL Drizzle does not model",
    async (dialect) => {
      const folder = folderOf(
        await generateOrmProject(["--orm", "drizzle", "--dialect", dialect], {
          "tsconfig.json": JSON.stringify({
            compilerOptions: {
              strict: true,
              noEmit: true,
              skipLibCheck: true,
              target: "es2023",
              module: "esnext",
              moduleResolution: "bundler",
            },
            include: ["*.ts"],
          }),
        }),
      );
      await expect(
        run(process.execPath, [
          createRequire(import.meta.url).resolve("typescript/bin/tsc"),
          "-p",
          folder,
        ]),
      ).resolves.toBeDefined();
      expect(
        readFileSync(join(folder, "bettermemory-migration.sql"), "utf8"),
      ).toContain(
        dialect === "sqlite"
          ? "CREATE VIRTUAL TABLE IF NOT EXISTS bettermemory_index_terms USING fts5"
          : "USING bm25",
      );
    },
  );

  it("writes SQLite SQL that drizzle-kit migrate applies after the schema's migration", async () => {
    const folder = folderOf(
      await generateOrmProject(["--orm", "drizzle", "--dialect", "sqlite"], {
        "drizzle.config.ts": `export default { dialect: "sqlite", schema: "./bettermemory-schema.ts", out: "./drizzle", dbCredentials: { url: "./memory.db" } };`,
      }),
    );
    await run(drizzleKitBin, ["generate"], { cwd: folder });
    await run(drizzleKitBin, ["generate", "--custom", "--name=bettermemory"], {
      cwd: folder,
    });
    const custom = readdirSync(join(folder, "drizzle")).find((name) =>
      name.endsWith("_bettermemory.sql"),
    );
    appendFileSync(
      join(folder, "drizzle", custom ?? "missing.sql"),
      readFileSync(join(folder, "bettermemory-migration.sql")),
    );
    await expect(
      run(drizzleKitBin, ["migrate"], { cwd: folder }),
    ).resolves.toBeDefined();
    const tables = new Database(join(folder, "memory.db"))
      .prepare(
        "SELECT name FROM sqlite_master WHERE name LIKE 'bettermemory_%'",
      )
      .pluck()
      .all();
    expect(tables).toEqual(
      expect.arrayContaining([
        "bettermemory_files",
        "bettermemory_messages",
        "bettermemory_index_entries",
        "bettermemory_index_terms",
        "bettermemory_index_trigrams",
      ]),
    );
  });
});

describe("bettermemory generate --orm prisma", () => {
  it.each(["postgresql", "sqlite"])(
    "adds models for the %s dialect to schema.prisma that validate, once however often it runs",
    async (dialect) => {
      const folder = folderOf(
        await generateOrmProject(
          ["--orm", "prisma", "--out", "schema.prisma"],
          prismaProject(dialect),
        ),
      );
      expect(
        await runCli(
          ["generate", "--orm", "prisma", "--out", "schema.prisma"],
          folder,
        ),
      ).toMatchObject({ ok: true });
      const schema = readFileSync(join(folder, "schema.prisma"), "utf8");
      expect(schema.match(/model BettermemoryMessage/g)).toHaveLength(1);
      expect(schema).toContain(
        dialect === "sqlite" ? "vector     Bytes?" : 'Unsupported("tsvector")?',
      );
      await expect(
        run(prismaBin, ["validate", "--schema", "schema.prisma"], {
          cwd: folder,
        }),
      ).resolves.toBeDefined();
    },
  );

  it("prints the models and the SQL when there is no schema.prisma", async () => {
    const printed = await runCli(
      ["generate", "--orm", "prisma", "--dialect", "sqlite"],
      tmpdir(),
    );
    expect(printed.ok && printed.value).toContain("model BettermemoryFile");
    expect(printed.ok && printed.value).toContain(
      "CREATE VIRTUAL TABLE IF NOT EXISTS bettermemory_index_trigrams",
    );
  });
});

describe("bettermemory generate", () => {
  it("names the fix for a missing or unknown --orm or --dialect", async () => {
    const failures = await Promise.all(
      [
        ["generate"],
        ["generate", "--orm", "kysely"],
        ["generate", "--orm", "drizzle"],
        ["generate", "--orm", "drizzle", "--dialect", "postgresql"],
      ].map(async (args) => {
        const failed = await runCli(args, tmpdir());
        return failed.ok ? undefined : failed.error.message;
      }),
    );
    expect(failures).toEqual([
      "generate needs --orm drizzle or --orm prisma.",
      'generate needs --orm drizzle or --orm prisma, not "kysely".',
      "generate --orm drizzle needs --dialect pg or sqlite.",
      '--orm drizzle supports --dialect pg or sqlite, not "postgresql".',
    ]);
  });
});
