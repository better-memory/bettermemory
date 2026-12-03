import { describe, expect, it, vi } from "vitest";

import { betterMemory } from "../../../core/better-memory.ts";
import { type TurnMessage } from "../../../core/define-plugin.ts";
import { inMemory } from "../../../storage/in-memory/create-in-memory-storage.ts";
import { type TranscriptsConfig } from "../../../transcripts/resolve-transcripts.ts";
import limits from "../upstream/limits.json" with { type: "json" };
import sessionsSearchDescription from "../upstream/prompts/sessions-search.description.md";
import sessionsSearchParams from "../upstream/prompts/sessions-search.param-descriptions.json" with { type: "json" };
import { sessionSearch } from "./session-search.ts";

const quiet = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };

const setup = (transcripts: TranscriptsConfig = { source: "bettermemory" }) => {
  const memory = betterMemory({
    storage: inMemory(),
    transcripts,
    plugins: [sessionSearch()],
    logger: quiet,
  });
  const record = (sessionId: string, messages: TurnMessage[], userId = "u1") =>
    memory.session({ sessionId, userId }).turnEnd({ messages });
  const search = async (input: object, userId = "u1"): Promise<unknown> => {
    const result = await memory
      .session({ sessionId: "now", userId })
      .callTool("sessions_search", input);
    expect(result.isError).toBe(false);
    return JSON.parse(result.text);
  };
  return { memory, record, search };
};

describe("openclaw.sessionSearch", () => {
  it("finds what was said in a past session, with the keys sessions_history takes", async () => {
    const { record, search } = setup();
    await record("s1", [
      { role: "user", text: "We picked Postgres for the billing service." },
      { role: "assistant", text: "Noted." },
    ]);
    expect(await search({ query: "billing" })).toEqual({
      results: [
        {
          sessionKey: "s1",
          sessionId: "s1",
          messageId: expect.any(String) as unknown,
          role: "user",
          timestamp: expect.any(String) as unknown,
          snippet: "We picked Postgres for the billing service.",
        },
      ],
    });
  });

  it("scans the transcripts when they are not indexed", async () => {
    const { record, search } = setup({ source: "bettermemory", index: false });
    await record("s1", [{ role: "user", text: "The launch moved to May." }]);
    expect(await search({ query: "launch" })).toMatchObject({
      results: [{ sessionId: "s1", snippet: "The launch moved to May." }],
    });
  });

  it("keeps each user's sessions apart", async () => {
    const { record, search } = setup();
    await record("s1", [{ role: "user", text: "My locker code is secret." }]);
    expect(await search({ query: "locker" }, "u2")).toEqual({ results: [] });
  });

  it("narrows to one session with sessionKey and leaves out tool messages", async () => {
    const { record, search } = setup();
    await record("s1", [{ role: "user", text: "Budget review on Monday." }]);
    await record("s2", [
      { role: "user", text: "Budget approved." },
      { role: "tool", text: "budget.xlsx saved" },
    ]);
    expect(await search({ query: "budget", sessionKey: "s2" })).toMatchObject({
      results: [{ sessionId: "s2", role: "user" }],
    });
    expect(
      ((await search({ query: "budget" })) as { results: unknown[] }).results,
    ).toHaveLength(2);
  });

  it("finds the sessionKey session's match when other sessions have more matches than the max limit", async () => {
    const { record, search } = setup();
    await record(
      "s1",
      Array.from({ length: 30 }, () => ({
        role: "user" as const,
        text: "Budget talk.",
      })),
    );
    await record("s2", [{ role: "user", text: "Budget approved." }]);
    expect(await search({ query: "budget", sessionKey: "s2" })).toMatchObject({
      results: [{ sessionId: "s2", snippet: "Budget approved." }],
    });
  });

  it("caps snippets at OpenClaw's 300 characters around the first match", async () => {
    const { record, search } = setup();
    await record("s1", [
      { role: "user", text: `${"a ".repeat(400)}zeppelin ${"b ".repeat(400)}` },
    ]);
    const { results } = (await search({ query: "zeppelin" })) as {
      results: [{ snippet: string }];
    };
    expect(results[0].snippet).toHaveLength(
      limits.sessionsSearch.snippetMaxChars.value,
    );
    expect(results[0].snippet).toContain("zeppelin");
  });

  it("returns 10 results by default and refuses more than 25", async () => {
    const { memory, record, search } = setup();
    for (const at of Array.from({ length: 12 }, (_, index) => index))
      await record(`s${at}`, [{ role: "user", text: `Standup notes ${at}.` }]);
    expect(
      ((await search({ query: "standup" })) as { results: unknown[] }).results,
    ).toHaveLength(limits.sessionsSearch.defaultLimit.value);
    expect(
      await memory
        .session({ sessionId: "now", userId: "u1" })
        .callTool("sessions_search", { query: "standup", limit: 26 }),
    ).toMatchObject({ isError: true });
  });

  it("throws at startup without a transcript source, naming both fixes", () => {
    expect(() => setup({ source: false })).toThrow(
      'Plugin "sessionSearch" requires a transcript source, and transcripts are turned off: remove transcripts: false (or source: false), or remove the plugin.',
    );
  });

  it("uses OpenClaw's sessions_search description, parameter wording and limits", () => {
    const { memory } = setup();
    const [tool] = memory.session({ sessionId: "now", userId: "u1" }).tools;
    expect(tool?.name).toBe("sessions_search");
    expect(tool?.description).toBe(sessionsSearchDescription.slice(0, -1));
    expect(tool?.inputSchema).toMatchObject({
      properties: {
        query: {
          description: sessionsSearchParams.query,
          minLength: 1,
          maxLength: limits.sessionsSearch.maxQueryChars.value,
        },
        limit: {
          description: "Maximum search results: 25. Defaults to 10.",
          maximum: limits.sessionsSearch.maxLimit.value,
        },
      },
      required: ["query"],
    });
  });
});
