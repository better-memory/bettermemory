import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";

import { betterMemory } from "../../core/better-memory.ts";
import { testStorage } from "../../testing/test-storage.ts";
import { generatePrismaClient } from "./_utils/generate-prisma-client.ts";
import { prismaStorage } from "./create-prisma-storage.ts";

const template = join(
  mkdtempSync(join(tmpdir(), "bettermemory-prisma-")),
  "template.db",
);
const generated = await generatePrismaClient("sqlite", `file:${template}`);
if (!generated.ok) throw generated.error;
const { PrismaClient } = generated.value;

const freshDatabase = () => {
  const path = join(
    mkdtempSync(join(tmpdir(), "bettermemory-prisma-")),
    "memory.db",
  );
  copyFileSync(template, path);
  return {
    path,
    prisma: new PrismaClient({
      adapter: new PrismaBetterSqlite3({ url: `file:${path}` }),
    }),
  };
};

testStorage("prisma (SQLite through better-sqlite3)", () =>
  prismaStorage(freshDatabase().prisma, { dialect: "sqlite" }),
);

describe("prismaStorage on SQLite", () => {
  it("stores messages in the models bettermemory generate added", async () => {
    const { path, prisma } = freshDatabase();
    const memory = betterMemory({
      storage: await prismaStorage(prisma, { dialect: "sqlite" }),
      transcripts: { source: "bettermemory" },
    });
    await memory
      .session({ sessionId: "s1", userId: "alice" })
      .turnEnd({ messages: [{ role: "user", text: "hello" }] });
    expect(
      new Database(path)
        .prepare("SELECT session_id, role, text FROM bettermemory_messages")
        .all(),
    ).toEqual([{ session_id: "s1", role: "user", text: "hello" }]);
  });
});
