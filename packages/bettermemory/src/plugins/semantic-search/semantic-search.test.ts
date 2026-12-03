import { describe, expect, it } from "vitest";

import { betterMemory } from "../../core/better-memory.ts";
import { inMemory } from "../../storage/in-memory/create-in-memory-storage.ts";
import { semanticSearch } from "./semantic-search.ts";

const concepts = [
  ["dog", "puppy", "pet", "biscuit"],
  ["postgres", "database", "sql", "billing"],
  ["coffee", "tea", "drink"],
];

const fakeEmbed = () => {
  const embedded: string[] = [];
  const embed = async (texts: string[]) => {
    embedded.push(...texts);
    return texts.map((text) => {
      const words = text.toLowerCase().split(/\W+/u);
      return concepts.map(
        (group) => words.filter((word) => group.includes(word)).length,
      );
    });
  };
  return { embed, embedded };
};

const setup = () => {
  const { embed, embedded } = fakeEmbed();
  const memory = betterMemory({
    storage: inMemory(),
    plugins: [semanticSearch()],
    transcripts: { source: "bettermemory" },
    embed,
  });
  const record = (sessionId: string, userId: string, text: string) =>
    memory
      .session({ sessionId, userId })
      .turnEnd({ messages: [{ id: `${sessionId}-user`, role: "user", text }] });
  const search = async (userId: string, query: string) => {
    const result = await memory
      .session({ sessionId: "s3", userId })
      .callTool("semantic_search", { query });
    return result.text.startsWith("[")
      ? (JSON.parse(result.text) as { sessionId: string }[]).map(
          ({ sessionId }) => sessionId,
        )
      : result.text;
  };
  return { record, search, embedded };
};

describe("semanticSearch", () => {
  it("finds the earlier message closest in meaning, without shared words", async () => {
    const { record, search } = setup();
    await record("s1", "alice", "We store invoices in Postgres.");
    await record("s2", "alice", "Biscuit chewed my shoes again.");
    expect((await search("alice", "my pet"))[0]).toBe("s2");
    expect((await search("alice", "which database"))[0]).toBe("s1");
  });

  it("embeds each message when its turn ends", async () => {
    const { record, embedded } = setup();
    await record("s1", "alice", "We store invoices in Postgres.");
    expect(embedded).toEqual(["We store invoices in Postgres."]);
  });

  it("never finds another user's messages", async () => {
    const { record, search } = setup();
    await record("s1", "bob", "Biscuit chewed my shoes again.");
    expect(await search("alice", "my pet")).toBe(
      'No messages from past sessions match "my pet".',
    );
    expect(await search("bob", "my pet")).toEqual(["s1"]);
  });

  it("throws at startup when transcripts.index is false", () => {
    expect(() =>
      betterMemory({
        storage: inMemory(),
        plugins: [semanticSearch()],
        transcripts: { source: "bettermemory", index: false },
        embed: fakeEmbed().embed,
      }),
    ).toThrow(/Plugin "semanticSearch" searches transcripts through the index/);
  });

  it("throws at startup without an embed function", () => {
    expect(() =>
      betterMemory({
        storage: inMemory(),
        plugins: [semanticSearch()],
        transcripts: { source: "bettermemory" },
      }),
    ).toThrow(
      'Plugin "semanticSearch" requires an embed function: set betterMemory({ embed }).',
    );
  });
});
