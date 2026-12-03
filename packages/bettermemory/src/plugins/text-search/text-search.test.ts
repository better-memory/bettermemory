import { describe, expect, it } from "vitest";

import { betterMemory } from "../../core/better-memory.ts";
import { inMemory } from "../../storage/in-memory/create-in-memory-storage.ts";
import { textSearch } from "./text-search.ts";

const setup = () => {
  const memory = betterMemory({
    storage: inMemory(),
    plugins: [textSearch()],
    transcripts: { source: "bettermemory" },
  });
  const record = (sessionId: string, userId: string, text: string) =>
    memory.session({ sessionId, userId }).turnEnd({
      messages: [
        { id: `${sessionId}-user`, role: "user", text },
        { id: `${sessionId}-reply`, role: "assistant", text: "Noted." },
      ],
    });
  const search = (userId: string, query: string) =>
    memory
      .session({ sessionId: "s3", userId })
      .callTool("text_search", { query });
  return { memory, record, search };
};

describe("textSearch", () => {
  it("finds the message from an earlier session that matches", async () => {
    const { record, search } = setup();
    await record(
      "s1",
      "alice",
      "For billing we picked Postgres because we need JSONB.",
    );
    await record("s2", "alice", "My dog is called Biscuit.");
    const result = await search("alice", "postgres billing");
    expect(result.isError).toBe(false);
    const found = JSON.parse(result.text) as { at: string }[];
    expect(found).toEqual([
      {
        sessionId: "s1",
        messageId: "s1-user",
        role: "user",
        at: found[0]?.at,
        excerpt: "For billing we picked Postgres because we need JSONB.",
      },
    ]);
    expect(found[0]?.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("matches a misspelled word", async () => {
    const { record, search } = setup();
    await record("s1", "alice", "For billing we picked Postgres.");
    await record("s2", "alice", "My dog is called Biscuit.");
    const result = await search("alice", "Biscit");
    expect(JSON.parse(result.text)).toMatchObject([
      { sessionId: "s2", messageId: "s2-user" },
    ]);
  });

  it("never finds another user's messages", async () => {
    const { record, search } = setup();
    await record("s1", "bob", "Bob's dog is called Biscuit.");
    expect(await search("alice", "Biscuit")).toEqual({
      text: 'No messages from past sessions match "Biscuit".',
      isError: false,
    });
    expect(JSON.parse((await search("bob", "Biscuit")).text)).toMatchObject([
      { sessionId: "s1" },
    ]);
  });

  it("cuts a long message down to an excerpt around the match", async () => {
    const { record, search } = setup();
    await record(
      "s1",
      "alice",
      `${"a".repeat(300)} the launch date is March 3 ${"b".repeat(300)}`,
    );
    const [hit] = JSON.parse((await search("alice", "launch")).text) as {
      excerpt: string;
    }[];
    expect(hit?.excerpt).toMatch(
      /^\.\.\.a+ the launch date is March 3 b+\.\.\.$/,
    );
    expect(hit?.excerpt.length).toBeLessThan(220);
  });

  it("puts a misspelled match inside the excerpt of a long message", async () => {
    const { record, search } = setup();
    await record(
      "s1",
      "alice",
      `${"a".repeat(300)} we moved the database to Postgres ${"b".repeat(300)}`,
    );
    const [hit] = JSON.parse((await search("alice", "databse")).text) as {
      excerpt: string;
    }[];
    expect(hit?.excerpt).toContain("the database to Postgres");
  });

  it("leaves out the session it is called from", async () => {
    const { memory, record } = setup();
    await record("s1", "alice", "My dog is called Biscuit.");
    expect(
      await memory
        .session({ sessionId: "s1", userId: "alice" })
        .callTool("text_search", { query: "Biscuit" }),
    ).toEqual({
      text: 'No messages from past sessions match "Biscuit".',
      isError: false,
    });
  });

  it("finds every member's messages in a group, and not another group's", async () => {
    const memory = betterMemory({
      storage: inMemory(),
      plugins: [textSearch({ scope: "group" })],
      transcripts: { source: "bettermemory" },
    });
    for (const [sessionId, userId, groupId, text] of [
      ["s1", "alice", "team", "deploys go out on fridays"],
      ["s2", "bob", "team", "deploys need two reviews"],
      ["s3", "carol", "other", "deploys are frozen"],
    ] as const)
      await memory
        .session({ sessionId, userId, groupId })
        .turnEnd({ messages: [{ role: "user", text }] });
    const result = await memory
      .session({ sessionId: "s4", userId: "alice", groupId: "team" })
      .callTool("text_search", { query: "deploys" });
    expect(
      (JSON.parse(result.text) as { sessionId: string }[])
        .map(({ sessionId }) => sessionId)
        .toSorted(),
    ).toEqual(["s1", "s2"]);
  });

  it("finds the group's sessions and not the user's private ones from a shared session", async () => {
    const { memory, record } = setup();
    await record("s1", "alice", "my salary is secret");
    await memory
      .session({
        sessionId: "s2",
        userId: "alice",
        groupId: "team",
        visibility: "shared",
      })
      .turnEnd({
        messages: [
          { id: "s2-user", role: "user", text: "the team salary review" },
        ],
      });
    const result = await memory
      .session({
        sessionId: "s3",
        userId: "alice",
        groupId: "team",
        visibility: "shared",
      })
      .callTool("text_search", { query: "salary" });
    expect(JSON.parse(result.text)).toMatchObject([
      { sessionId: "s2", messageId: "s2-user" },
    ]);
  });

  it("throws at startup when transcripts.index is false", () => {
    expect(() =>
      betterMemory({
        storage: inMemory(),
        plugins: [textSearch()],
        transcripts: { source: "bettermemory", index: false },
      }),
    ).toThrow(/Plugin "textSearch" searches transcripts through the index/);
  });

  it("throws at startup when transcripts are turned off", () => {
    expect(() =>
      betterMemory({
        storage: inMemory(),
        plugins: [textSearch()],
        transcripts: false,
      }),
    ).toThrow(/Plugin "textSearch" requires a transcript source/);
  });
});
