import { execFile } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { betterMemory } from "../../core/better-memory.ts";
import { definePlugin } from "../../core/define-plugin.ts";
import { ok } from "../../core/result/result.ts";
import { testStorage } from "../../testing/test-storage.ts";
import { dockerPostgres } from "../_utils/docker-postgres.ts";
import { postgres } from "./create-postgres-storage.ts";

const images = {
  paradedb: "paradedb/paradedb:0.27.1-pg17",
  plain: "postgres:17",
};

const quiet = { logger: { info: () => undefined } };
const dockerVersion = await dockerPostgres.unavailable;

afterAll(dockerPostgres.stopAll);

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

if (dockerVersion !== undefined)
  describe("postgres on Docker", () => {
    it.skip(`needs Docker, which is not available: ${dockerVersion}`);
  });
else {
  const paradedb = dockerPostgres.start(images.paradedb);
  const plain = dockerPostgres.start(images.plain);
  beforeAll(() => Promise.all([paradedb, plain]));

  const freshStorage = async (database: Promise<pg.Pool>) => {
    const pool = await database;
    const storage = await postgres(pool, quiet);
    expect(await storage.migrate()).toMatchObject({ ok: true });
    await pool.query(
      "TRUNCATE bettermemory_files, bettermemory_messages, bettermemory_index_entries",
    );
    return storage;
  };

  const remember = async (
    database: Promise<pg.Pool>,
    turns: { sessionId: string; userId: string; text: string }[],
  ) => {
    const memory = betterMemory({
      storage: await freshStorage(database),
      plugins: [sessionSearch],
      transcripts: { source: "bettermemory" },
    });
    for (const { sessionId, userId, text } of turns)
      await memory
        .session({ sessionId, userId })
        .turnEnd({ messages: [{ role: "user", text }] });
    return memory;
  };

  testStorage(`postgres (${images.paradedb})`, () => freshStorage(paradedb));

  testStorage(`postgres (${images.plain}, no BM25)`, () => freshStorage(plain));

  describe(`postgres BM25 (${images.paradedb})`, () => {
    it("reports bm25 only when pg_search is installed", async () => {
      expect((await freshStorage(paradedb)).index.capabilities).toMatchObject({
        bm25: true,
        fulltext: true,
      });
      expect((await freshStorage(plain)).index.capabilities).toMatchObject({
        bm25: false,
        fulltext: true,
      });
    });

    it("ranks the message that uses the term most first", async () => {
      const memory = await remember(paradedb, [
        { sessionId: "s1", userId: "alice", text: "I walked the dog today" },
        {
          sessionId: "s2",
          userId: "alice",
          text: "green tea, more green tea and oolong tea",
        },
        { sessionId: "s3", userId: "alice", text: "coffee and a little tea" },
      ]);
      expect(
        await memory
          .session({ sessionId: "s4", userId: "alice" })
          .callTool("search", { query: "teas" }),
      ).toEqual({
        text: "s2: green tea, more green tea and oolong tea\ns3: coffee and a little tea",
        isError: false,
      });
    });

    it("finds only the searching user's messages", async () => {
      const memory = await remember(paradedb, [
        { sessionId: "s1", userId: "alice", text: "alice hides the key" },
        { sessionId: "s2", userId: "bob", text: "bob hides the key" },
      ]);
      expect(
        await memory
          .session({ sessionId: "s3", userId: "bob" })
          .callTool("search", { query: "key" }),
      ).toEqual({ text: "s2: bob hides the key", isError: false });
    });

    it("keeps message text only in the messages table", async () => {
      const text = "the spare key hides under the blue flowerpot";
      await remember(paradedb, [{ sessionId: "s1", userId: "alice", text }]);
      const pool = await paradedb;
      const { rows: tables } = await pool.query<{ name: string }>(
        "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public'",
      );
      const holding = await Promise.all(
        tables.map(async ({ name }) => {
          const { rows } = await pool.query<{ found: boolean }>(
            `SELECT EXISTS (SELECT 1 FROM ${name} AS row WHERE row_to_json(row)::text LIKE '%flowerpot%') AS found`,
          );
          return rows[0]?.found === true ? [name] : [];
        }),
      );
      expect(holding.flat()).toEqual(["bettermemory_messages"]);
      const { rows: entries } = await pool.query(
        "SELECT terms, message_position IS NOT NULL AS linked FROM bettermemory_index_entries",
      );
      expect(entries).toEqual([{ terms: null, linked: true }]);
    });

    it("ranks a stored file with BM25 and other text with ts_rank_cd, logging that once", async () => {
      const lines: string[] = [];
      const pool = await paradedb;
      await freshStorage(paradedb);
      const storage = await postgres(pool, {
        logger: { info: (line: string) => lines.push(line) },
      });
      await pool.query(
        "INSERT INTO bettermemory_files (path, text, etag) VALUES ('users/alice/NOTES.md', 'likes oolong tea', '1')",
      );
      const keys = { scope: "users/alice/" };
      expect(
        await storage.index.upsert("notes", [
          { id: "file", terms: "likes oolong tea", keys },
          { id: "harness-1", terms: "tea from a harness transcript", keys },
          { id: "harness-2", terms: "more tea from a harness", keys },
        ]),
      ).toMatchObject({ ok: true });
      const ranked = await storage.index.search("notes", {
        text: "tea",
        filter: keys,
      });
      expect(
        ranked.ok ? ranked.value.map(({ id }) => id).toSorted() : [],
      ).toEqual(["file", "harness-1", "harness-2"]);
      const { rows } = await pool.query(
        "SELECT id, file_path, terms IS NULL AS linked FROM bettermemory_index_entries ORDER BY id",
      );
      expect(rows).toEqual([
        { id: "file", file_path: "users/alice/NOTES.md", linked: true },
        { id: "harness-1", file_path: null, linked: false },
        { id: "harness-2", file_path: null, linked: false },
      ]);
      expect(lines).toEqual([expect.stringContaining('the "notes" index')]);
    });

    it("links each user's message to that user's own row when texts are identical", async () => {
      const pool = await paradedb;
      const storage = await freshStorage(paradedb);
      const text = "the spare key is under the mat";
      const users = ["alice", "bob"];
      await pool.query(
        "INSERT INTO bettermemory_messages (owner, session_id, id, role, text) VALUES ('transcripts/users/alice/', 's1', 'm1', 'user', $1), ('transcripts/users/bob/', 's1', 'm1', 'user', $1)",
        [text],
      );
      expect(
        await storage.index.upsert(
          "transcripts",
          users.map((userId) => ({
            id: userId,
            terms: text,
            keys: { sessionId: "s1", userId, groupId: "", sharedWith: "" },
          })),
        ),
      ).toMatchObject({ ok: true });
      const { rows } = await pool.query(
        "SELECT entry.id, message.owner FROM bettermemory_index_entries AS entry JOIN bettermemory_messages AS message ON message.position = entry.message_position ORDER BY entry.id",
      );
      expect(rows).toEqual([
        { id: "alice", owner: "transcripts/users/alice/" },
        { id: "bob", owner: "transcripts/users/bob/" },
      ]);
    });

    it("keeps one user's file search unchanged when another user with the same text edits theirs", async () => {
      const pool = await paradedb;
      const storage = await freshStorage(paradedb);
      const template = "remember the oolong tea";
      await pool.query(
        "INSERT INTO bettermemory_files (path, text, etag) VALUES ('users/alice/MEMORY.md', $1, '1'), ('users/bob/MEMORY.md', $1, '1')",
        [template],
      );
      const alice = { scope: "users/alice/" };
      const bob = { scope: "users/bob/" };
      expect(
        await storage.index.upsert("memory", [
          { id: "alice", terms: template, keys: alice },
          { id: "bob", terms: template, keys: bob },
        ]),
      ).toMatchObject({ ok: true });
      await pool.query(
        "UPDATE bettermemory_files SET text = 'switched to espresso' WHERE path = 'users/alice/MEMORY.md'",
      );
      const search = async (text: string, filter: Record<string, string>) => {
        const ranked = await storage.index.search("memory", { text, filter });
        return ranked.ok ? ranked.value.map(({ id }) => id) : ranked.error;
      };
      expect(await search("espresso", alice)).toEqual(["alice"]);
      expect(await search("espresso", bob)).toEqual([]);
      expect(await search("oolong", bob)).toEqual(["bob"]);
    });

    it("bettermemory migrate exits after migrating through a pg.Client", async () => {
      const folder = mkdtempSync(join(tmpdir(), "bettermemory-cli-"));
      writeFileSync(
        join(folder, "bettermemory.config.ts"),
        [
          `import pg from ${JSON.stringify(createRequire(import.meta.url).resolve("pg"))};`,
          `import { postgres } from ${JSON.stringify(fileURLToPath(new URL("create-postgres-storage.ts", import.meta.url)))};`,
          `const client = new pg.Client(${JSON.stringify((await paradedb).options.connectionString)});`,
          "await client.connect();",
          "export default { storage: await postgres(client) };",
        ].join("\n"),
      );
      const { stdout } = await promisify(execFile)(
        process.execPath,
        [
          fileURLToPath(new URL("../../../dist/cli.mjs", import.meta.url)),
          "migrate",
        ],
        { cwd: folder, timeout: 20_000 },
      );
      expect(stdout).toMatch(/Applied|up to date/u);
    });

    it("creates the BM25 indexes in a migration it runs once", async () => {
      const pool = await paradedb;
      expect(await (await postgres(pool, quiet)).migrate()).toMatchObject({
        value: { pending: [] },
      });
      const { rows } = await pool.query(
        "SELECT version, name FROM bettermemory_migrations ORDER BY version",
      );
      expect(rows).toEqual([
        { version: 1, name: "initial" },
        { version: 2, name: "bm25" },
      ]);
      const { rows: plainRows } = await (
        await plain
      ).query("SELECT version FROM bettermemory_migrations");
      expect(plainRows).toEqual([{ version: 1 }]);
    });
  });
}
