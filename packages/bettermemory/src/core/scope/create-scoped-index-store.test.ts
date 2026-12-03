import { describe, expect, it } from "vitest";
import { z } from "zod";

import { inMemory } from "../../storage/in-memory/create-in-memory-storage.ts";
import { betterMemory } from "../better-memory.ts";
import { definePlugin } from "../define-plugin.ts";
import { ok } from "../result/result.ts";

const notes = definePlugin<{ save: { text: string }; find: { text: string } }>({
  id: "notes",
  requires: ["bm25"],
  tools: {
    save: {
      description: "Save a note.",
      input: z.object({ text: z.string() }),
      execute: async ({ text }, ctx) => {
        await ctx.index?.upsert("notes", [{ id: text, terms: text, keys: {} }]);
        return ok("saved");
      },
    },
    find: {
      description: "Find notes.",
      input: z.object({ text: z.string() }),
      execute: async ({ text }, ctx) => {
        const ranked = await ctx.index?.search("notes", { text });
        return ok(
          ranked?.ok === true ? ranked.value.map(({ id }) => id).join(",") : "",
        );
      },
    },
  },
});

describe("createScopedIndexStore", () => {
  it("keeps each user's index entries to that user", async () => {
    const memory = betterMemory({ storage: inMemory(), plugins: [notes] });
    const alice = memory.session({ sessionId: "s1", userId: "alice" });
    const bob = memory.session({ sessionId: "s2", userId: "bob" });
    await alice.callTool("save", { text: "alice likes tea" });
    await bob.callTool("save", { text: "bob likes tea" });
    expect(await alice.callTool("find", { text: "tea" })).toMatchObject({
      text: "alice likes tea",
    });
    expect(await bob.callTool("find", { text: "tea" })).toMatchObject({
      text: "bob likes tea",
    });
  });

  it("keeps each plugin's collections to that plugin, even with the same name", async () => {
    const other = definePlugin<{ peek: { text: string } }>({
      id: "other",
      requires: ["bm25"],
      tools: {
        peek: {
          description: "Find another plugin's notes.",
          input: z.object({ text: z.string() }),
          execute: async ({ text }, ctx) => {
            const ranked = await ctx.index?.search("notes", { text });
            return ok(ranked?.ok === true ? String(ranked.value.length) : "");
          },
        },
      },
    });
    const session = betterMemory({
      storage: inMemory(),
      plugins: [notes, other],
    }).session({ sessionId: "s1", userId: "alice" });
    await session.callTool("save", { text: "alice likes tea" });
    expect(await session.callTool("peek", { text: "tea" })).toMatchObject({
      text: "0",
    });
  });

  it("gives the index only to plugins that require it", async () => {
    const seen: boolean[] = [];
    const probe = definePlugin({
      id: "probe",
      hooks: {
        sessionStart: (ctx) => {
          seen.push(ctx.index !== undefined, ctx.transcripts !== undefined);
        },
      },
    });
    await betterMemory({ storage: inMemory(), plugins: [probe] })
      .session({ sessionId: "s1" })
      .sessionStart();
    expect(seen).toEqual([false, false]);
  });
});
