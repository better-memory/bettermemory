import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  betterMemory,
  type BetterMemoryConfig,
} from "../core/better-memory.ts";
import {
  definePlugin,
  type TranscriptSearchOptions,
} from "../core/define-plugin.ts";
import { ok } from "../core/result/result.ts";
import { parseSessionIds } from "../core/scope/parse-session-ids.ts";
import { inMemory } from "../storage/in-memory/create-in-memory-storage.ts";

const sessionSearch = definePlugin<{ search: { query: string } }>({
  id: "sessionSearch",
  requires: ["transcripts"],
  tools: {
    search: {
      description: "Search past sessions.",
      input: z.object({ query: z.string() }),
      execute: async ({ query }, ctx) => {
        const ranked = await ctx.transcripts?.search(query, { fuzzy: true });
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

const searchWith = (
  id: string,
  scope: "user" | "group" | "global",
  options: TranscriptSearchOptions,
) =>
  definePlugin<{ search: { query: string } }>({
    id,
    scope,
    requires: ["transcripts"],
    tools: {
      search: {
        description: "Search past sessions.",
        input: z.object({ query: z.string() }),
        execute: async ({ query }, ctx) => {
          const ranked = await ctx.transcripts?.search(query, options);
          if (ranked === undefined) return ok("no transcripts");
          if (!ranked.ok) return ok(ranked.error.message);
          return ok(
            ranked.value
              .map(({ sessionId, message }) => `${sessionId}: ${message.text}`)
              .join("\n"),
          );
        },
      },
    },
  });

const groupSearch = searchWith("sessionSearch", "group", {});
const globalSearch = searchWith("sessionSearch", "global", {});
const pastSearch = searchWith("sessionSearch", "user", {
  pastSessionsOnly: true,
  limit: 1,
});
const oneSessionSearch = searchWith("sessionSearch", "user", {
  sessionId: "old",
  limit: 1,
});

const setup = (config: Partial<BetterMemoryConfig> = {}) => {
  const storage = inMemory();
  const memory = betterMemory({
    storage,
    plugins: [sessionSearch],
    transcripts: { source: "bettermemory" },
    ...config,
  });
  return { storage, memory };
};

describe("searchTranscripts", () => {
  it("finds a message from an earlier session and fills in its text from the transcript", async () => {
    const { memory } = setup();
    await memory.session({ sessionId: "s1", userId: "alice" }).turnEnd({
      messages: [{ role: "user", text: "My cat is called Mittens" }],
    });
    const result = await memory
      .session({ sessionId: "s2", userId: "alice" })
      .callTool("search", { query: "Mittens" });
    expect(result).toEqual({
      text: "s1: My cat is called Mittens",
      isError: false,
    });
  });

  it("never returns another user's messages", async () => {
    const { memory } = setup();
    await memory
      .session({ sessionId: "s1", userId: "bob" })
      .turnEnd({ messages: [{ role: "user", text: "Bob likes tea" }] });
    const result = await memory
      .session({ sessionId: "s2", userId: "alice" })
      .callTool("search", { query: "tea" });
    expect(result.text).toBe("");
  });

  it("keeps a session with no ids out of every user's messages", async () => {
    const { memory } = setup();
    await memory
      .session({ sessionId: "s1", userId: "bob" })
      .turnEnd({ messages: [{ role: "user", text: "Bob likes tea" }] });
    await memory
      .session({ sessionId: "s2" })
      .turnEnd({ messages: [{ role: "user", text: "anyone likes tea" }] });
    const result = await memory
      .session({ sessionId: "s3" })
      .callTool("search", { query: "tea" });
    expect(result.text).toBe("s2: anyone likes tea");
  });

  it("indexes each message once however often it indexes", async () => {
    const { memory } = setup();
    const session = memory.session({ sessionId: "s1", userId: "alice" });
    await session.turnEnd({ messages: [{ role: "user", text: "green tea" }] });
    await session.callTool("search", { query: "tea" });
    await session.turnEnd({ messages: [{ role: "user", text: "more tea" }] });
    const result = await session.callTool("search", { query: "tea" });
    expect(result.text.split("\n").toSorted()).toEqual([
      "s1: green tea",
      "s1: more tea",
    ]);
  });

  it("indexes the current session lazily before a search", async () => {
    const { storage, memory } = setup();
    const ids = parseSessionIds({ sessionId: "s1", userId: "alice" });
    if (!ids.ok) throw ids.error;
    expect(
      await storage.transcripts.append(
        ids.value.sessionId,
        [{ id: "m1", role: "user", text: "written by another process" }],
        { userId: ids.value.userId },
      ),
    ).toMatchObject({ ok: true });
    const result = await memory
      .session({ sessionId: "s1", userId: "alice" })
      .callTool("search", { query: "process" });
    expect(result.text).toBe("s1: written by another process");
  });

  it("scans the transcripts and logs a hint once when there is no index", async () => {
    const logger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };
    const { memory } = setup({
      transcripts: { source: "bettermemory", index: false },
      logger,
    });
    await memory
      .session({ sessionId: "s1", userId: "alice" })
      .turnEnd({ messages: [{ role: "user", text: "likes oolong" }] });
    const result = await memory
      .session({ sessionId: "s2", userId: "alice" })
      .callTool("search", { query: "oolong" });
    expect(result.text).toBe("s1: likes oolong");
    await memory
      .session({ sessionId: "s3", userId: "alice" })
      .callTool("search", { query: "oolong" });
    expect(logger.info).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("Remove transcripts.index: false"),
    );
  });

  it("tells the model a group's transcripts need the index when there is none", async () => {
    const { memory } = setup({
      transcripts: { source: "bettermemory", index: false },
      plugins: [groupSearch],
    });
    const result = await memory
      .session({ sessionId: "s1", userId: "alice", groupId: "team" })
      .callTool("search", { query: "oolong" });
    expect(result.text).toMatch(/needs the transcript index/);
  });

  it("finds a group session that has a userId from a group-scope plugin, and not another group's", async () => {
    const { memory } = setup({ plugins: [groupSearch] });
    await memory
      .session({ sessionId: "s1", userId: "alice", groupId: "team" })
      .turnEnd({ messages: [{ role: "user", text: "deploy on fridays" }] });
    await memory
      .session({ sessionId: "s2", userId: "carol", groupId: "other" })
      .turnEnd({ messages: [{ role: "user", text: "deploy on mondays" }] });
    const result = await memory
      .session({ sessionId: "s3", userId: "bob", groupId: "team" })
      .callTool("search", { query: "deploy" });
    expect(result.text).toBe("s1: deploy on fridays");
  });

  it("searches only the sessions of the session's user and group from a global-scope plugin", async () => {
    const { memory } = setup({ plugins: [globalSearch] });
    await memory
      .session({ sessionId: "s1", userId: "alice", groupId: "team" })
      .turnEnd({ messages: [{ role: "user", text: "tea in the team" }] });
    await memory
      .session({ sessionId: "s2", userId: "alice" })
      .turnEnd({ messages: [{ role: "user", text: "tea alone" }] });
    const result = await memory
      .session({ sessionId: "s3", userId: "alice", groupId: "team" })
      .callTool("search", { query: "tea" });
    expect(result.text).toBe("s1: tea in the team");
  });

  it("keeps a user's private sessions out of a shared session, and finds the group's", async () => {
    const { memory } = setup();
    await memory
      .session({ sessionId: "s1", userId: "alice" })
      .turnEnd({ messages: [{ role: "user", text: "my salary is secret" }] });
    await memory
      .session({
        sessionId: "s2",
        userId: "alice",
        groupId: "team",
        visibility: "shared",
      })
      .turnEnd({
        messages: [{ role: "user", text: "the team salary review" }],
      });
    await memory
      .session({ sessionId: "s5", userId: "alice", groupId: "team" })
      .turnEnd({ messages: [{ role: "user", text: "my salary in the team" }] });
    const shared = await memory
      .session({
        sessionId: "s3",
        userId: "alice",
        groupId: "team",
        visibility: "shared",
      })
      .callTool("search", { query: "salary" });
    expect(shared.text).toBe("s2: the team salary review");
    const sharedWithoutGroup = await memory
      .session({ sessionId: "s4", userId: "alice", visibility: "shared" })
      .callTool("search", { query: "salary" });
    expect(sharedWithoutGroup.text).toBe("");
    const inPrivate = await memory
      .session({ sessionId: "s6", userId: "alice", groupId: "team" })
      .callTool("search", { query: "salary" });
    expect(inPrivate.text.split("\n").toSorted()).toEqual([
      "s1: my salary is secret",
      "s2: the team salary review",
      "s5: my salary in the team",
    ]);
  });

  it("leaves out the current session when asked for past sessions only, and still fills the limit", async () => {
    const { memory } = setup({ plugins: [pastSearch] });
    await memory
      .session({ sessionId: "s1", userId: "alice" })
      .turnEnd({ messages: [{ role: "user", text: "tea from before" }] });
    const current = memory.session({ sessionId: "s2", userId: "alice" });
    await current.turnEnd({
      messages: [
        { role: "user", text: "tea tea tea now" },
        { role: "assistant", text: "tea tea tea again" },
      ],
    });
    const result = await current.callTool("search", { query: "tea" });
    expect(result.text).toBe("s1: tea from before");
  });

  it("narrows to one session without missing its lower-ranked messages", async () => {
    const { memory } = setup({ plugins: [oneSessionSearch] });
    await memory.session({ sessionId: "old", userId: "alice" }).turnEnd({
      messages: [{ role: "user", text: "billing runs on postgres" }],
    });
    await Promise.all(
      Array.from({ length: 5 }, (_, at) =>
        memory.session({ sessionId: `new-${at}`, userId: "alice" }).turnEnd({
          messages: [{ role: "user", text: "billing billing billing" }],
        }),
      ),
    );
    const result = await memory
      .session({ sessionId: "s9", userId: "alice" })
      .callTool("search", { query: "billing" });
    expect(result.text).toBe("old: billing runs on postgres");
  });

  it("throws at startup when a plugin searches transcripts through the index and transcripts.index is false", () => {
    const textSearch = definePlugin({
      id: "textSearch",
      requires: ["transcripts", "fulltext"],
    });
    expect(() =>
      setup({
        plugins: [textSearch],
        transcripts: { source: "bettermemory", index: false },
      }),
    ).toThrow(/Plugin "textSearch" searches transcripts through the index/);
  });

  it("indexes a custom transcript source by default", async () => {
    const storage = inMemory();
    const memory = betterMemory({
      storage,
      plugins: [sessionSearch],
      transcripts: { source: storage.transcripts },
    });
    const ids = parseSessionIds({ sessionId: "s1", userId: "alice" });
    if (!ids.ok) throw ids.error;
    expect(
      await storage.transcripts.append(
        ids.value.sessionId,
        [{ id: "m1", role: "user", text: "a databse migration" }],
        { userId: ids.value.userId },
      ),
    ).toMatchObject({ ok: true });
    await memory.session({ sessionId: "s1", userId: "alice" }).turnEnd({
      messages: [],
    });
    const result = await memory
      .session({ sessionId: "s2", userId: "alice" })
      .callTool("search", { query: "database" });
    expect(result.text).toBe("s1: a databse migration");
  });

  it("throws at startup when a plugin needs transcripts and they are turned off", () => {
    expect(() => setup({ transcripts: { source: false } })).toThrow(
      'Plugin "sessionSearch" requires a transcript source, and transcripts are turned off: remove transcripts: false (or source: false), or remove the plugin.',
    );
  });
});
