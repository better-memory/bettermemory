import { drizzle } from "drizzle-orm/node-postgres";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { testStorage } from "../../testing/test-storage.ts";
import { dockerPostgres } from "../_utils/docker-postgres.ts";
import { generateDrizzleSql } from "./_utils/generate-drizzle-sql.ts";
import { drizzleStorage } from "./create-drizzle-storage.ts";

const images = {
  paradedb: "paradedb/paradedb:0.27.1-pg17",
  plain: "postgres:17",
};
const quiet = { info: () => undefined };
const dockerVersion = await dockerPostgres.unavailable;

afterAll(dockerPostgres.stopAll);

if (dockerVersion !== undefined)
  describe("drizzleStorage on Docker", () => {
    it.skip(`needs Docker, which is not available: ${dockerVersion}`);
  });
else {
  const schema = await generateDrizzleSql("pg");
  if (!schema.ok) throw schema.error;
  const withSchema = async (image: string) => {
    const pool = await dockerPostgres.start(image);
    for (const statement of schema.value) await pool.query(statement);
    return pool;
  };
  const paradedb = withSchema(images.paradedb);
  const plain = withSchema(images.plain);
  beforeAll(() => Promise.all([paradedb, plain]));
  const freshStorage = async (database: Promise<pg.Pool>) => {
    const pool = await database;
    await pool.query(
      "TRUNCATE bettermemory_files, bettermemory_messages, bettermemory_index_entries",
    );
    return drizzleStorage(drizzle({ client: pool }), {
      dialect: "pg",
      logger: quiet,
    });
  };

  testStorage(`drizzle (node-postgres, ${images.paradedb})`, () =>
    freshStorage(paradedb),
  );
  testStorage(`drizzle (node-postgres, ${images.plain}, no BM25)`, () =>
    freshStorage(plain),
  );

  describe("drizzleStorage on Docker", () => {
    it("ranks with BM25 when pg_search is installed", async () => {
      expect((await freshStorage(paradedb)).index.capabilities.bm25).toBe(true);
      expect((await freshStorage(plain)).index.capabilities.bm25).toBe(false);
    });
  });
}
