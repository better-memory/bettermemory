import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { type Result } from "../core/result/result.ts";
import { runCli } from "./run-cli.ts";

const sqliteStorage = fileURLToPath(
  new URL("../storage/sqlite/create-sqlite-storage.ts", import.meta.url),
);

const projectWith = (config: string) => {
  const folder = mkdtempSync(join(tmpdir(), "bettermemory-cli-"));
  writeFileSync(join(folder, "bettermemory.config.ts"), config);
  return folder;
};

const sqliteProject = () => {
  const folder = mkdtempSync(join(tmpdir(), "bettermemory-cli-"));
  const database = join(folder, "memory.db");
  writeFileSync(
    join(folder, "bettermemory.config.ts"),
    [
      'import { DatabaseSync } from "node:sqlite";',
      `import { sqlite } from ${JSON.stringify(sqliteStorage)};`,
      `export default { storage: sqlite(new DatabaseSync(${JSON.stringify(database)})) };`,
    ].join("\n"),
  );
  return { folder, database };
};

const outputOf = (result: Result<string, Error>) =>
  result.ok ? result.value : undefined;

const failureOf = (result: Result<string, Error>) =>
  result.ok ? undefined : result.error.message;

const tablesIn = (database: string) =>
  new DatabaseSync(database)
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'bettermemory%'",
    )
    .all()
    .map(({ name }) => name);

describe("bettermemory migrate", () => {
  it("applies the migrations once, and a second run has nothing to do", async () => {
    const { folder, database } = sqliteProject();
    expect(await runCli(["migrate"], folder)).toEqual(
      expect.objectContaining({
        ok: true,
        value: "Applied 1 migration(s): 1 initial.",
      }),
    );
    expect(tablesIn(database)).toEqual(
      expect.arrayContaining([
        "bettermemory_migrations",
        "bettermemory_files",
        "bettermemory_messages",
        "bettermemory_index_entries",
      ]),
    );
    expect(await runCli(["migrate"], folder)).toMatchObject({
      ok: true,
      value: "The database is up to date. There is nothing to migrate.",
    });
    expect(
      new DatabaseSync(database)
        .prepare("SELECT version FROM bettermemory_migrations")
        .all(),
    ).toEqual([{ version: 1 }]);
  });

  it("prints the SQL in a dry run and creates nothing", async () => {
    const { folder, database } = sqliteProject();
    const planned = await runCli(["migrate", "--dry-run"], folder);
    expect(outputOf(planned)).toContain(
      "CREATE TABLE IF NOT EXISTS bettermemory_files",
    );
    expect(tablesIn(database)).toEqual([]);
  });

  it("reads the config from --config", async () => {
    const { folder } = sqliteProject();
    expect(
      await runCli(
        ["migrate", "--config", join(folder, "bettermemory.config.ts")],
        tmpdir(),
      ),
    ).toMatchObject({ ok: true });
  });

  it("prints help", async () => {
    for (const args of [[], ["--help"], ["migrate", "-h"]])
      expect(outputOf(await runCli(args, tmpdir()))).toContain(
        "Usage: bettermemory <command>",
      );
  });

  it("names the fix when there is no config", async () => {
    const folder = mkdtempSync(join(tmpdir(), "bettermemory-cli-"));
    expect(failureOf(await runCli(["migrate"], folder))).toContain(
      "pass --config <path>",
    );
  });

  it("names the fix when the config has no SQL storage", async () => {
    const folder = projectWith('export default { storage: "./memory" };');
    expect(failureOf(await runCli(["migrate"], folder))).toContain(
      "export default { storage: sqlite(db) }",
    );
  });

  it("rejects an unknown command or option", async () => {
    expect(failureOf(await runCli(["migrat"], tmpdir()))).toContain(
      'Unknown command "migrat"',
    );
    expect(failureOf(await runCli(["migrate", "--force"], tmpdir()))).toContain(
      "Unknown option '--force'",
    );
  });
});
