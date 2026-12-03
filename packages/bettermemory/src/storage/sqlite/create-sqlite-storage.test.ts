import Database from "better-sqlite3";
import { DatabaseSync } from "node:sqlite";
import { load as loadSqliteVec } from "sqlite-vec";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { betterMemory } from "../../core/better-memory.ts";
import { definePlugin } from "../../core/define-plugin.ts";
import { ok } from "../../core/result/result.ts";
import { testStorage } from "../../testing/test-storage.ts";
import { sqlite } from "./create-sqlite-storage.ts";

const body = "remember that the spare key hides under the blue flowerpot";

const sessionSearch = definePlugin<{ search: { query: string } }>({
  id: "sessionSearch",
  requires: ["transcripts"],
  tools: {
    search: {
      description: "Search past sessions.",
      input: z.object({ query: z.string() }),
      execute: async ({ query }, ctx) => {
        const ranked = await ctx.transcripts?.search(query);
        if (ranked === undefined || !ranked.ok) return ok("no transcripts");
        return ok(
          ranked.value
            .map(({ sessionId, message }) => `${sessionId}: ${message.text}`)
            .join("\n"),
        );
      },
    },
  },
});

const textOf = (value: unknown): string =>
  value instanceof Uint8Array ? new TextDecoder().decode(value) : String(value);

testStorage("sqlite (better-sqlite3 with sqlite-vec)", () => {
  const db = new Database(":memory:");
  loadSqliteVec(db);
  return sqlite(db);
});

testStorage("sqlite (node:sqlite)", () => sqlite(new DatabaseSync(":memory:")));

describe("sqlite", () => {
  it("records a turn as rows and indexes it without copying the message text", async () => {
    const db = new DatabaseSync(":memory:");
    const memory = betterMemory({
      storage: sqlite(db),
      plugins: [sessionSearch],
      transcripts: { source: "bettermemory" },
    });
    await memory
      .session({ sessionId: "s1", userId: "alice" })
      .turnEnd({ messages: [{ role: "user", text: body }] });
    expect(
      db
        .prepare("SELECT session_id, role, text FROM bettermemory_messages")
        .all(),
    ).toEqual([{ session_id: "s1", role: "user", text: body }]);
    const indexTables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'bettermemory_index%'",
      )
      .all()
      .map(({ name }) => String(name));
    expect(indexTables).toContain("bettermemory_index_terms_data");
    const indexed = indexTables.flatMap((table) =>
      db
        .prepare(`SELECT * FROM "${table}"`)
        .all()
        .flatMap((row) => Object.values(row).map(textOf)),
    );
    expect(indexed.filter((text) => text.includes("key hides under"))).toEqual(
      [],
    );
    expect(
      await memory
        .session({ sessionId: "s2", userId: "alice" })
        .callTool("search", { query: "flowerpot" }),
    ).toEqual({ text: `s1: ${body}`, isError: false });
  });

  it("records the migrations it ran and runs none twice", async () => {
    const db = new DatabaseSync(":memory:");
    const first = await sqlite(db).migrate();
    expect(first).toMatchObject({
      ok: true,
      value: { pending: [{ version: 1 }] },
    });
    expect(await sqlite(db).migrate()).toMatchObject({
      ok: true,
      value: { pending: [] },
    });
    expect(
      db.prepare("SELECT version, name FROM bettermemory_migrations").all(),
    ).toEqual([{ version: 1, name: "initial" }]);
  });

  it("plans migrations in a dry run without creating tables", async () => {
    const db = new DatabaseSync(":memory:");
    const plan = await sqlite(db).migrate({ dryRun: true });
    expect(plan.ok && plan.value.statements.join("\n")).toContain(
      "CREATE TABLE IF NOT EXISTS bettermemory_files",
    );
    expect(db.prepare("SELECT name FROM sqlite_master").all()).toEqual([]);
  });
});
