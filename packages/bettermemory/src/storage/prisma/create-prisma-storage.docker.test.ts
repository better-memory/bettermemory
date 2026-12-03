import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { testStorage } from "../../testing/test-storage.ts";
import { dockerPostgres } from "../_utils/docker-postgres.ts";
import { generatePrismaClient } from "./_utils/generate-prisma-client.ts";
import { prismaStorage } from "./create-prisma-storage.ts";

const images = {
  paradedb: "paradedb/paradedb:0.27.1-pg17",
  plain: "postgres:17",
};
const quiet = { info: () => undefined };
const dockerVersion = await dockerPostgres.unavailable;

afterAll(dockerPostgres.stopAll);

if (dockerVersion !== undefined)
  describe("prismaStorage on Docker", () => {
    it.skip(`needs Docker, which is not available: ${dockerVersion}`);
  });
else {
  const withClient = async (image: string) => {
    const pool = await dockerPostgres.start(image);
    const url = pool.options.connectionString ?? "";
    const generated = await generatePrismaClient("postgresql", url);
    if (!generated.ok) throw generated.error;
    const prisma = new generated.value.PrismaClient({
      adapter: new PrismaPg({ connectionString: url }),
    });
    return { pool, prisma };
  };
  const paradedb = withClient(images.paradedb);
  const plain = withClient(images.plain);
  beforeAll(() => Promise.all([paradedb, plain]));
  const freshStorage = async (
    database: Promise<Awaited<ReturnType<typeof withClient>>>,
  ) => {
    const { pool, prisma } = await database;
    await pool.query(
      "TRUNCATE bettermemory_files, bettermemory_messages, bettermemory_index_entries",
    );
    return prismaStorage(prisma, { dialect: "postgresql", logger: quiet });
  };

  testStorage(`prisma (adapter-pg, ${images.paradedb})`, () =>
    freshStorage(paradedb),
  );
  testStorage(`prisma (adapter-pg, ${images.plain}, no BM25)`, () =>
    freshStorage(plain),
  );

  describe("prismaStorage on Docker", () => {
    it("ranks with BM25 when pg_search is installed", async () => {
      expect((await freshStorage(paradedb)).index.capabilities.bm25).toBe(true);
      expect((await freshStorage(plain)).index.capabilities.bm25).toBe(false);
    });
  });
}
