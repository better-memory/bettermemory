import { describe, expect, it } from "vitest";

import { betterMemory } from "../../../core/better-memory.ts";
import { inMemory } from "../../../storage/in-memory/create-in-memory-storage.ts";
import { sessionSearch } from "./session-search.ts";

const setup = () => {
  const memory = betterMemory({
    storage: inMemory(),
    plugins: [sessionSearch()],
    transcripts: { source: "bettermemory" },
  });
  const record = (sessionId: string, userId: string, texts: string[]) =>
    memory.session({ sessionId, userId }).turnEnd({
      messages: texts.map((text, at) => ({
        id: `${sessionId}-${at}`,
        role: at % 2 === 0 ? "user" : "assistant",
        text,
      })),
    });
  const search = async (userId: string, input: Record<string, unknown>) => {
    const result = await memory
      .session({ sessionId: "now", userId })
      .callTool("session_search", input);
    return result.isError
      ? result.text
      : (JSON.parse(result.text) as Record<string, unknown>);
  };
  return { record, search };
};

const numbered = (count: number) =>
  Array.from({ length: count }, (_, at) => `message ${at + 1}`);

describe("hermes sessionSearch", () => {
  it("finds a past session's message and returns the messages around it", async () => {
    const { record, search } = setup();
    await record("s1", "alice", [
      "Which database for billing?",
      "Postgres, because we need JSONB.",
      "Great, go with that.",
    ]);
    await record("s2", "alice", ["My dog is called Biscuit.", "Cute."]);
    expect(await search("alice", { query: "JSONB" })).toMatchObject({
      success: true,
      query: "JSONB",
      count: 1,
      results: [
        {
          session_id: "s1",
          match_message_id: 2,
          messages_before: 0,
          messages_after: 0,
          messages: [
            { id: 1, role: "user", content: "Which database for billing?" },
            {
              id: 2,
              role: "assistant",
              content: "Postgres, because we need JSONB.",
            },
            { id: 3, role: "user", content: "Great, go with that." },
          ],
        },
      ],
    });
  });

  it("scrolls a window around any message and reads a whole session", async () => {
    const { record, search } = setup();
    await record("s1", "alice", numbered(30));
    const scrolled = await search("alice", {
      session_id: "s1",
      around_message_id: 10,
      window: 2,
    });
    expect(scrolled).toMatchObject({
      session_id: "s1",
      messages_before: 7,
      messages_after: 18,
    });
    expect(
      (scrolled as { messages: { content: string }[] }).messages.map(
        ({ content }) => content,
      ),
    ).toEqual([
      "message 8",
      "message 9",
      "message 10",
      "message 11",
      "message 12",
    ]);
    expect(
      await search("alice", { session_id: "s1", around_message_id: 1 }),
    ).toMatchObject({ window: 5, messages_before: 0, messages_after: 24 });
    expect(
      await search("alice", { session_id: "s1", around_message_id: 31 }),
    ).toBe(
      'NotFoundError: Session "s1" has no message 31. Its messages are numbered 1 to 30.',
    );
    const whole = (await search("alice", { session_id: "s1", query: " " })) as {
      messages: { content: string }[];
    };
    expect(whole).toMatchObject({ message_count: 30, truncated: false });
    expect(whole.messages.map(({ content }) => content)).toEqual(numbered(30));
    await record("s2", "alice", numbered(31));
    const long = (await search("alice", { session_id: "s2" })) as {
      messages: { content: string }[];
    };
    expect(long).toMatchObject({
      message_count: 31,
      truncated: true,
      message:
        "Session has 31 messages; showing first 20 + last 10. Pass around_message_id (any id above) to scroll the middle.",
    });
    expect(long.messages.map(({ content }) => content)).toEqual([
      ...numbered(20),
      ...numbered(31).slice(-10),
    ]);
  });

  it("searches inside one session and gives the ids to scroll around", async () => {
    const { record, search } = setup();
    await record("s1", "alice", ["deploy on Fly", "ok", "deploy failed", "hm"]);
    await record("s2", "alice", ["deploy on Render", "ok"]);
    expect(
      await search("alice", { session_id: "s1", query: "deploy" }),
    ).toMatchObject({
      count: 2,
      matches: expect.arrayContaining([
        expect.objectContaining({ id: 1, content: "deploy on Fly" }),
        expect.objectContaining({ id: 3, content: "deploy failed" }),
      ]) as unknown,
    });
  });

  it("finds a match inside a named session even when many other sessions match more strongly", async () => {
    const { record, search } = setup();
    await record("old", "alice", ["billing postgres"]);
    await Promise.all(
      Array.from({ length: 320 }, (_, at) =>
        record(`new-${at}`, "alice", [
          "billing postgres billing postgres billing postgres",
        ]),
      ),
    );
    expect(
      await search("alice", { session_id: "old", query: "billing postgres" }),
    ).toMatchObject({
      count: 1,
      matches: [{ id: 1, content: "billing postgres" }],
    });
  });

  it("never finds or reads another user's sessions", async () => {
    const { record, search } = setup();
    await record("s1", "bob", ["Bob's dog is called Biscuit."]);
    expect(await search("alice", { query: "Biscuit" })).toMatchObject({
      count: 0,
      results: [],
    });
    expect(await search("alice", { session_id: "s1" })).toBe(
      'NotFoundError: There is no past session "s1" to read.',
    );
    expect(await search("bob", { query: "Biscuit" })).toMatchObject({
      count: 1,
    });
  });

  it("leaves out the current session and the sessions it is told to skip", async () => {
    const { record, search } = setup();
    await record("now", "alice", ["kiwi in this session"]);
    await record("s1", "alice", ["kiwi before"]);
    await record("s2", "alice", ["kiwi again"]);
    expect(
      await search("alice", { query: "kiwi", exclude_session_ids: ["s2"] }),
    ).toMatchObject({ count: 1, results: [{ session_id: "s1" }] });
  });

  it("finds a past session when the current session has more matches than it scans", async () => {
    const { record, search } = setup();
    await record(
      "now",
      "alice",
      Array.from({ length: 310 }, () => "kiwi"),
    );
    await record("s1", "alice", ["kiwi before"]);
    expect(await search("alice", { query: "kiwi" })).toMatchObject({
      count: 1,
      results: [{ session_id: "s1" }],
    });
  });

  it("says which arguments it cannot use", async () => {
    const { search } = setup();
    expect(await search("alice", { query: "x", after: "7d" })).toBe(
      "InvalidInputError: session_search here does not support after. Call it again without it.",
    );
    expect(await search("alice", {})).toBe(
      "InvalidInputError: session_search here cannot browse recent sessions. Pass a query to search past sessions, or a session_id to read one.",
    );
  });

  it("throws at startup when transcripts are turned off", () => {
    expect(() =>
      betterMemory({
        storage: inMemory(),
        plugins: [sessionSearch()],
        transcripts: false,
      }),
    ).toThrow(
      'Plugin "sessionSearch" requires a transcript source, and transcripts are turned off: remove transcripts: false (or source: false), or remove the plugin.',
    );
  });
});
