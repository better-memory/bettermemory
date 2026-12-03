import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { vector } from "@electric-sql/pglite-pgvector";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { betterMemory } from "../../core/better-memory.ts";
import { definePlugin } from "../../core/define-plugin.ts";
import { ok } from "../../core/result/result.ts";
import { testStorage } from "../../testing/test-storage.ts";
import { postgres } from "./create-postgres-storage.ts";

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

const quiet = { logger: { info: () => undefined } };

const withExtensions = PGlite.create({ extensions: { vector, pg_trgm } }).then(
  async (db) => {
    await db.exec(
      "CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS pg_trgm;",
    );
    return db;
  },
);
const plain = PGlite.create();

beforeAll(() => Promise.all([withExtensions, plain]), 30_000);

const freshStorage = async (database: Promise<PGlite>) => {
  const db = await database;
  const storage = await postgres(db, quiet);
  expect(await storage.migrate()).toMatchObject({ ok: true });
  await db.exec(
    "TRUNCATE bettermemory_files, bettermemory_messages, bettermemory_index_entries",
  );
  return storage;
};

testStorage("postgres (PGlite with pg_trgm and pgvector)", () =>
  freshStorage(withExtensions),
);

testStorage("postgres (PGlite, no extensions)", () => freshStorage(plain));

describe("postgres", () => {
  it("reports fuzzy search only when pg_trgm is installed, and never bm25", async () => {
    expect((await freshStorage(withExtensions)).index.capabilities).toEqual({
      fulltext: true,
      bm25: false,
      fuzzy: true,
      vector: true,
    });
    expect((await freshStorage(plain)).index.capabilities).toMatchObject({
      bm25: false,
      fuzzy: false,
    });
  });

  it("logs once that its ranking is not BM25", async () => {
    const lines: string[] = [];
    await postgres(await plain, {
      logger: { info: (line: string) => lines.push(line) },
    });
    expect(lines).toEqual([expect.stringContaining("not BM25")]);
  });

  it("records a turn as rows and indexes it without copying the message text", async () => {
    const db = await withExtensions;
    const memory = betterMemory({
      storage: await freshStorage(withExtensions),
      plugins: [sessionSearch],
      transcripts: { source: "bettermemory" },
    });
    await memory
      .session({ sessionId: "s1", userId: "alice" })
      .turnEnd({ messages: [{ role: "user", text: body }] });
    expect(
      (
        await db.query(
          "SELECT session_id, role, text FROM bettermemory_messages",
        )
      ).rows,
    ).toEqual([{ session_id: "s1", role: "user", text: body }]);
    const { rows } = await db.query<{ row: string }>(
      "SELECT row_to_json(entry)::text AS row FROM bettermemory_index_entries AS entry",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.row).not.toContain("key hides under");
    expect(
      await memory
        .session({ sessionId: "s2", userId: "alice" })
        .callTool("search", { query: "flowerpot" }),
    ).toEqual({ text: `s1: ${body}`, isError: false });
  });

  it("records the migrations it ran and runs none twice", async () => {
    const db = await PGlite.create();
    expect(await (await postgres(db, quiet)).migrate()).toMatchObject({
      value: { pending: [{ version: 1 }] },
    });
    expect(await (await postgres(db, quiet)).migrate()).toMatchObject({
      value: { pending: [] },
    });
    const { rows } = await db.query(
      "SELECT version, name FROM bettermemory_migrations",
    );
    expect(rows).toEqual([{ version: 1, name: "initial" }]);
  });

  it("runs one query at a time on a client, as pg requires", async () => {
    const inFlight = { now: 0, most: 0 };
    const client = {
      query: async (sql: string) => {
        inFlight.now += 1;
        inFlight.most = Math.max(inFlight.most, inFlight.now);
        await new Promise((resolve) => setTimeout(resolve, 1));
        inFlight.now -= 1;
        return {
          rows: sql.startsWith("SELECT extname")
            ? [{ extname: "pg_search" }, { extname: "vector" }]
            : [],
        };
      },
    };
    const storage = await postgres(client, quiet);
    expect(
      await storage.index.search("memory", {
        text: "flowerpot",
        vector: [1, 0],
      }),
    ).toMatchObject({ ok: true, value: [] });
    expect(inFlight.most).toBe(1);
  });

  it("names the problem when the database cannot be reached", async () => {
    const db = await PGlite.create();
    await db.close();
    await expect(postgres(db, quiet)).rejects.toThrow(
      "postgres() could not list the database's extensions",
    );
  });
});
