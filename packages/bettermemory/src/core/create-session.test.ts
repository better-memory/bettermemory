import { describe, expect, it, vi } from "vitest";

import { z } from "zod";

import { inMemory } from "../storage/in-memory/create-in-memory-storage.ts";
import { betterMemory } from "./better-memory.ts";
import { definePlugin } from "./define-plugin.ts";
import { NotFoundError } from "./result/errors.ts";
import { err, ok } from "./result/result.ts";

const counter = definePlugin({
  id: "counter",
  hooks: {
    turnEnd: async (ctx) => {
      const seen = await ctx.state.get("turns");
      const turns = seen.ok && typeof seen.value === "number" ? seen.value : 0;
      const saved = await ctx.state.set("turns", turns + 1);
      if (!saved.ok) ctx.log.warn(saved.error.message);
    },
    turnStart: async (ctx) => {
      const seen = await ctx.state.get("turns");
      const turns = seen.ok && typeof seen.value === "number" ? seen.value : 0;
      return [{ id: "turns", text: `turns so far: ${turns}` }];
    },
  },
});

describe("memory.session", () => {
  it("keeps plugin session state across session objects", async () => {
    const memory = betterMemory({ storage: inMemory(), plugins: [counter] });
    await memory.session({ sessionId: "s1" }).turnEnd({ messages: [] });
    await memory.session({ sessionId: "s1" }).turnEnd({ messages: [] });
    expect(
      await memory.session({ sessionId: "s1" }).turnStart({ text: "hi" }),
    ).toBe("turns so far: 2");
    expect(
      await memory.session({ sessionId: "s2" }).turnStart({ text: "hi" }),
    ).toBe("turns so far: 0");
  });

  it("keeps the session state of two users with the same session id apart", async () => {
    const memory = betterMemory({ storage: inMemory(), plugins: [counter] });
    await memory
      .session({ sessionId: "s1", userId: "alice" })
      .turnEnd({ messages: [] });
    expect(
      await memory
        .session({ sessionId: "s1", userId: "bob" })
        .turnStart({ text: "hi" }),
    ).toBe("turns so far: 0");
  });

  it("keeps every plugin's state when many plugins set state in one turn", async () => {
    const setter = (index: number) =>
      definePlugin({
        id: `p${index}`,
        hooks: {
          turnEnd: async (ctx) => {
            void (await ctx.state.set("n", index));
          },
          turnStart: async (ctx) => {
            const seen = await ctx.state.get("n");
            return [{ id: "n", text: String(seen.ok ? seen.value : "") }];
          },
        },
      });
    const memory = betterMemory({
      storage: inMemory(),
      plugins: [0, 1, 2, 3, 4, 5].map(setter),
    });
    await memory.session({ sessionId: "s1" }).turnEnd({ messages: [] });
    expect(
      await memory.session({ sessionId: "s1" }).turnStart({ text: "hi" }),
    ).toBe("0\n\n1\n\n2\n\n3\n\n4\n\n5");
  });

  it("joins turn context blocks in plugin order", async () => {
    const block = (id: string, text: string) =>
      definePlugin({ id, hooks: { turnStart: () => [{ id, text }] } });
    const session = betterMemory({
      storage: inMemory(),
      plugins: [block("a", "first"), block("b", ""), block("c", "second")],
    }).session({ sessionId: "s1" });
    expect(await session.turnStart({ text: "hi" })).toBe("first\n\nsecond");
  });

  it("tells plugins which harness runs the session", async () => {
    const harness = definePlugin({
      id: "harness",
      hooks: {
        turnStart: (ctx) => [{ id: "harness", text: ctx.harness ?? "none" }],
      },
    });
    const memory = betterMemory({ storage: inMemory(), plugins: [harness] });
    expect(
      await memory
        .session({ sessionId: "s1", harness: "ai-sdk" })
        .turnStart({ text: "hi" }),
    ).toBe("ai-sdk");
    expect(
      await memory.session({ sessionId: "s1" }).turnStart({ text: "hi" }),
    ).toBe("none");
  });

  it("logs a throwing hook and still runs every other plugin", async () => {
    const log = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };
    const broken = definePlugin({
      id: "broken",
      hooks: {
        sessionStart: () => {
          throw new Error("boom");
        },
        turnStart: async () => {
          throw new Error("boom");
        },
        turnEnd: () => {
          throw new Error("boom");
        },
      },
    });
    const soul = definePlugin({
      id: "soul",
      hooks: { sessionStart: () => [{ id: "soul", text: "be kind" }] },
    });
    const memory = betterMemory({
      storage: inMemory(),
      plugins: [broken, soul, counter],
      logger: log,
    });
    const session = memory.session({ sessionId: "s1" });
    expect(await session.sessionStart()).toBe("be kind");
    await session.turnEnd({ messages: [] });
    expect(await session.turnStart({ text: "hi" })).toBe("turns so far: 1");
    expect(log.error).toHaveBeenCalledTimes(3);
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining('plugin "broken"'),
      expect.objectContaining({ message: "boom" }),
    );
  });

  it("reads a past session's messages only within the plugin's scope", async () => {
    const reader = definePlugin<{ read: { sessionId: string } }>({
      id: "reader",
      requires: ["transcripts"],
      tools: {
        read: {
          description: "Read a past session.",
          input: z.object({ sessionId: z.string() }),
          execute: async ({ sessionId }, ctx) => {
            const read = await ctx.transcripts?.getMessages(sessionId);
            if (read === undefined || !read.ok)
              return err(read?.error ?? new NotFoundError("no transcripts"));
            return ok(read.value.map(({ text }) => text).join("\n"));
          },
        },
      },
    });
    const memory = betterMemory({
      storage: inMemory(),
      plugins: [reader],
      transcripts: { source: "bettermemory" },
    });
    await memory.session({ sessionId: "s1", userId: "alice" }).turnEnd({
      messages: [
        { role: "user", text: "hi" },
        { role: "assistant", text: "hello" },
      ],
    });
    const read = (userId: string) =>
      memory
        .session({ sessionId: "s2", userId })
        .callTool("read", { sessionId: "s1" });
    expect(await read("alice")).toEqual({ text: "hi\nhello", isError: false });
    expect(await read("bob")).toEqual({
      text: 'NotFoundError: There is no past session "s1" to read.',
      isError: true,
    });
  });

  it("reads a group's past session from a group-scope plugin and not another group's", async () => {
    const reader = definePlugin<{ read: { sessionId: string } }>({
      id: "reader",
      scope: "group",
      requires: ["transcripts"],
      tools: {
        read: {
          description: "Read a past session.",
          input: z.object({ sessionId: z.string() }),
          execute: async ({ sessionId }, ctx) => {
            const read = await ctx.transcripts?.getMessages(sessionId);
            if (read === undefined || !read.ok)
              return err(read?.error ?? new NotFoundError("no transcripts"));
            return ok(read.value.map(({ text }) => text).join("\n"));
          },
        },
      },
    });
    const memory = betterMemory({
      storage: inMemory(),
      plugins: [reader],
      transcripts: { source: "bettermemory" },
    });
    await memory
      .session({ sessionId: "s1", groupId: "team" })
      .turnEnd({ messages: [{ role: "user", text: "standup at 10" }] });
    const read = (groupId: string) =>
      memory
        .session({ sessionId: "s2", groupId })
        .callTool("read", { sessionId: "s1" });
    expect(await read("team")).toEqual({
      text: "standup at 10",
      isError: false,
    });
    expect((await read("other")).isError).toBe(true);
  });

  it("reads no past session from a shared session without a group", async () => {
    const reader = definePlugin<{ read: { sessionId: string } }>({
      id: "reader",
      requires: ["transcripts"],
      tools: {
        read: {
          description: "Read a past session.",
          input: z.object({ sessionId: z.string() }),
          execute: async ({ sessionId }, ctx) => {
            const read = await ctx.transcripts?.getMessages(sessionId);
            if (read === undefined || !read.ok)
              return err(read?.error ?? new NotFoundError("no transcripts"));
            return ok(read.value.map(({ text }) => text).join("\n"));
          },
        },
      },
    });
    const memory = betterMemory({
      storage: inMemory(),
      plugins: [reader],
      transcripts: { source: "bettermemory" },
    });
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
      .turnEnd({ messages: [{ role: "user", text: "standup at 10" }] });
    const read = (sessionId: string, groupId?: string) =>
      memory
        .session({
          sessionId: "s3",
          userId: "alice",
          visibility: "shared",
          ...(groupId === undefined ? {} : { groupId }),
        })
        .callTool("read", { sessionId });
    expect(await read("s2", "team")).toEqual({
      text: "standup at 10",
      isError: false,
    });
    expect((await read("s1")).isError).toBe(true);
  });

  it("reads only the group's shared sessions from a shared session", async () => {
    const reader = definePlugin<{ read: { sessionId: string } }>({
      id: "reader",
      requires: ["transcripts"],
      tools: {
        read: {
          description: "Read a past session.",
          input: z.object({ sessionId: z.string() }),
          execute: async ({ sessionId }, ctx) => {
            const read = await ctx.transcripts?.getMessages(sessionId);
            if (read === undefined || !read.ok)
              return err(read?.error ?? new NotFoundError("no transcripts"));
            return ok(read.value.map(({ text }) => text).join("\n"));
          },
        },
      },
    });
    const memory = betterMemory({
      storage: inMemory(),
      plugins: [reader],
      transcripts: { source: "bettermemory" },
    });
    const say = (
      session: { sessionId: string; groupId?: string; visibility?: "shared" },
      text: string,
    ) =>
      memory
        .session({ userId: "alice", ...session })
        .turnEnd({ messages: [{ role: "user", text }] });
    await say({ sessionId: "private" }, "my salary is secret");
    await say({ sessionId: "private-in-team", groupId: "team" }, "my review");
    await say(
      { sessionId: "other-team", groupId: "other", visibility: "shared" },
      "other plans",
    );
    await say(
      { sessionId: "team-chat", groupId: "team", visibility: "shared" },
      "standup at 10",
    );
    const read = (sessionId: string) =>
      memory
        .session({
          sessionId: "now",
          userId: "alice",
          groupId: "team",
          visibility: "shared",
        })
        .callTool("read", { sessionId });
    expect(await read("team-chat")).toEqual({
      text: "standup at 10",
      isError: false,
    });
    for (const sessionId of ["private", "private-in-team", "other-team"])
      expect(await read(sessionId)).toEqual({
        text: `NotFoundError: There is no past session "${sessionId}" to read.`,
        isError: true,
      });
  });
});
