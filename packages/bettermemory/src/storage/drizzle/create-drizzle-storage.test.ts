import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { vector } from "@electric-sql/pglite-pgvector";
import Database from "better-sqlite3";
import { drizzle as drizzleSqlite } from "drizzle-orm/better-sqlite3";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { load as loadSqliteVec } from "sqlite-vec";
import { beforeAll, describe, expect, it } from "vitest";

import { betterMemory } from "../../core/better-memory.ts";
import { testStorage } from "../../testing/test-storage.ts";
import { generateDrizzleSql } from "./_utils/generate-drizzle-sql.ts";
import { drizzleStorage } from "./create-drizzle-storage.ts";

const quiet = { info: () => undefined };

const sqliteSchema = await generateDrizzleSql("sqlite");
const postgresSchema = await generateDrizzleSql("pg");
if (!sqliteSchema.ok) throw sqliteSchema.error;
if (!postgresSchema.ok) throw postgresSchema.error;

const sqliteDatabase = () => {
  const client = new Database(":memory:");
  loadSqliteVec(client);
  for (const statement of sqliteSchema.value) client.exec(statement);
  return { client, db: drizzleSqlite({ client }) };
};

const withExtensions = PGlite.create({ extensions: { vector, pg_trgm } }).then(
  async (client) => {
    await client.exec(
      "CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS pg_trgm;",
    );
    for (const statement of postgresSchema.value) await client.exec(statement);
    return client;
  },
);

beforeAll(() => withExtensions, 30_000);

const freshPostgres = async () => {
  const client = await withExtensions;
  await client.exec(
    "TRUNCATE bettermemory_files, bettermemory_messages, bettermemory_index_entries",
  );
  return drizzleStorage(drizzlePglite({ client }), {
    dialect: "pg",
    logger: quiet,
  });
};

testStorage("drizzle (better-sqlite3 with sqlite-vec)", () =>
  drizzleStorage(sqliteDatabase().db, { dialect: "sqlite" }),
);

testStorage("drizzle (PGlite with pg_trgm and pgvector)", freshPostgres);

describe("drizzleStorage", () => {
  it("stores files and messages in the tables bettermemory generate wrote", async () => {
    const { client, db } = sqliteDatabase();
    const memory = betterMemory({
      storage: await drizzleStorage(db, { dialect: "sqlite" }),
      transcripts: { source: "bettermemory" },
    });
    await memory
      .session({ sessionId: "s1", userId: "alice" })
      .turnEnd({ messages: [{ role: "user", text: "hello" }] });
    expect(
      client
        .prepare("SELECT session_id, role, text FROM bettermemory_messages")
        .all(),
    ).toEqual([{ session_id: "s1", role: "user", text: "hello" }]);
  });

  it("reports the same capabilities as postgres()", async () => {
    expect((await freshPostgres()).index.capabilities).toEqual({
      fulltext: true,
      bm25: false,
      fuzzy: true,
      vector: true,
    });
  });

  it("names the fix when the dialect does not match the database", async () => {
    await expect(
      drizzleStorage(sqliteDatabase().db, { dialect: "pg" }),
    ).rejects.toThrow(
      'Pass the dialect of your drizzle() call: "pg" or "sqlite"',
    );
  });
});
