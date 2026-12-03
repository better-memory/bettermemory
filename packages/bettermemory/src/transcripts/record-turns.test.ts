import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { betterMemory } from "../core/better-memory.ts";
import { parseSessionIds } from "../core/scope/parse-session-ids.ts";
import { fs } from "../storage/fs/create-fs-storage.ts";
import { inMemory } from "../storage/in-memory/create-in-memory-storage.ts";

const alice = (() => {
  const ids = parseSessionIds({ sessionId: "s1", userId: "alice" });
  if (!ids.ok) throw ids.error;
  return ids.value;
})();

describe("recordTurns", () => {
  it("writes each completed turn to the session's JSONL file", async () => {
    const storage = inMemory();
    const session = betterMemory({
      storage,
      transcripts: { source: "bettermemory" },
    }).session({ sessionId: "s1", userId: "alice" });
    await session.turnEnd({
      messages: [
        { id: "m1", role: "user", text: "I like green tea" },
        { id: "m2", role: "assistant", text: "Noted." },
      ],
    });
    await session.turnEnd({
      messages: [{ role: "user", text: "and oolong" }],
    });
    const stored = await storage.transcripts.getMessages(alice.sessionId, {
      userId: alice.userId,
    });
    const lines = stored.ok ? stored.value : [];
    expect(lines.map(({ text }) => text)).toEqual([
      "I like green tea",
      "Noted.",
      "and oolong",
    ]);
    expect(lines.slice(0, 2).map(({ id }) => id)).toEqual(["m1", "m2"]);
    expect(lines[2]?.id).toEqual(expect.any(String));
  });

  it("records a retried turn once", async () => {
    const storage = inMemory();
    const session = betterMemory({
      storage,
      transcripts: { source: "bettermemory" },
    }).session({ sessionId: "s1", userId: "alice" });
    const turn = {
      messages: [{ role: "user" as const, text: "I like green tea" }],
    };
    await session.turnEnd(turn);
    await session.turnEnd(turn);
    await session.turnEnd({ messages: [{ role: "user", text: "and oolong" }] });
    const stored = await storage.transcripts.getMessages(alice.sessionId, {
      userId: alice.userId,
    });
    expect(stored.ok ? stored.value.map(({ text }) => text) : []).toEqual([
      "I like green tea",
      "and oolong",
    ]);
  });

  it("records nothing when transcripts are off", async () => {
    const storage = inMemory();
    await betterMemory({ storage })
      .session({ sessionId: "s1", userId: "alice" })
      .turnEnd({ messages: [{ role: "user", text: "hi" }] });
    expect(
      await storage.transcripts.listSessions({ userId: alice.userId }),
    ).toMatchObject({ value: [] });
  });

  it("keeps message bodies out of the index file", async () => {
    const root = mkdtempSync(join(tmpdir(), "bettermemory-transcripts-"));
    const body = "my grandmother's secret recipe uses cardamom";
    await betterMemory({
      storage: fs(root),
      transcripts: { source: "bettermemory" },
    })
      .session({ sessionId: "s1", userId: "alice" })
      .turnEnd({ messages: [{ id: "m1", role: "user", text: body }] });
    const indexFile = readFileSync(
      join(root, "_index/transcripts.json"),
      "utf8",
    );
    expect(indexFile).toContain("cardamom");
    expect(indexFile).not.toContain(body);
    expect(
      readFileSync(join(root, "transcripts/users/alice/s1.jsonl"), "utf8"),
    ).toContain(body);
  });
});
