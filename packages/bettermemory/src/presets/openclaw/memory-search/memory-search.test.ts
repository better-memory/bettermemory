import { describe, expect, it, vi } from "vitest";

import { betterMemory } from "../../../core/better-memory.ts";
import { type EmbedFn } from "../../../core/define-plugin.ts";
import { inMemory } from "../../../storage/in-memory/create-in-memory-storage.ts";
import { scopedTestFiles } from "../_utils/scoped-test-files.ts";
import { dailyNotes } from "../daily-notes/daily-notes.ts";
import { memoryFile } from "../memory-file/memory-file.ts";
import { memoryGet } from "../memory-get/memory-get.ts";
import limits from "../upstream/limits.json" with { type: "json" };
import citations from "../upstream/prompts/memory-citations-on.md";
import corpusOutcomeGuidance from "../upstream/prompts/memory-search-corpus-outcome-guidance.md";
import memorySources from "../upstream/prompts/memory-search-sources.md";
import memorySearchDescription from "../upstream/prompts/memory-search.description.md";
import memorySearchSchema from "../upstream/prompts/memory-search.schema.json" with { type: "json" };
import sessionRecallGuidance from "../upstream/prompts/memory-session-recall-guidance.md";
import { memorySearch } from "./memory-search.ts";

const quiet = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };

const setup = (embed?: EmbedFn) => {
  const storage = inMemory();
  const memory = betterMemory({
    storage,
    plugins: [memoryFile(), dailyNotes(), memoryGet(), memorySearch()],
    logger: quiet,
    ...(embed === undefined ? {} : { embed }),
  });
  const session = (userId = "u1") =>
    memory.session({ sessionId: "s1", userId });
  const search = async (input: object, userId = "u1"): Promise<unknown> => {
    const result = await session(userId).callTool("memory_search", input);
    expect(result.isError).toBe(false);
    return JSON.parse(result.text);
  };
  return { storage, session, search };
};

const today = () => `memory/${new Date().toISOString().slice(0, 10)}.md`;

const concepts = [
  ["oolong", "tea", "beverage", "drinks"],
  ["car", "vehicle", "drives"],
];

const conceptEmbed = (embedded: string[] = []): EmbedFn =>
  vi.fn(async (texts: string[]) => {
    embedded.push(...texts);
    return texts.map((text) =>
      concepts.map((words) =>
        words.some((word) => text.toLowerCase().includes(word)) ? 1 : 0,
      ),
    );
  });

describe("openclaw.memorySearch", () => {
  it("finds a fact written with update_memory and returns the path and lines memory_get reads", async () => {
    const { session, search } = setup();
    await session().callTool("update_memory", {
      action: "replace_all",
      text: "# Memory\n\n- Deploys go out on Fridays.\n- The staging database is Postgres 16.\n",
    });
    const found = await search({ query: "staging database" });
    expect(found).toMatchObject({
      mode: "keyword",
      results: [
        {
          path: "MEMORY.md",
          startLine: 1,
          endLine: 4,
          score: 1,
          source: "memory",
          citation: "MEMORY.md#L1-L4",
          snippet: expect.stringContaining("Postgres 16") as unknown,
        },
      ],
    });
    const read = await session().callTool("memory_get", {
      path: "MEMORY.md",
      from: 4,
      lines: 1,
    });
    expect(JSON.parse(read.text)).toMatchObject({
      status: "ok",
      text: "- The staging database is Postgres 16.",
    });
  });

  it("searches USER.md and daily notes under memory/", async () => {
    const { storage, session, search } = setup();
    void (await scopedTestFiles(storage.files).write(
      "USER.md",
      "- Call me Sam.\n",
    ));
    await session().callTool("memory_append", {
      text: "Met Dana about the roadmap.",
    });
    expect(await search({ query: "roadmap" })).toMatchObject({
      results: [{ path: today(), startLine: 1, endLine: 1 }],
    });
    expect(await search({ query: "Sam" })).toMatchObject({
      results: [{ path: "USER.md" }],
    });
  });

  it("reindexes a file when it changes and forgets text that is gone", async () => {
    const { session, search } = setup();
    const save = (text: string) =>
      session().callTool("update_memory", { action: "replace_all", text });
    await save("- Likes oolong.\n");
    expect(await search({ query: "oolong" })).toMatchObject({
      results: [{ path: "MEMORY.md" }],
    });
    await save("- Likes coffee.\n");
    expect(await search({ query: "oolong" })).toEqual({
      results: [],
      mode: "keyword",
    });
    expect(await search({ query: "coffee" })).toMatchObject({
      results: [{ snippet: "- Likes coffee." }],
    });
  });

  it("splits a long file into passages of OpenClaw's 400 tokens (about 1,600 characters) with an 80-token overlap", async () => {
    const { storage, search } = setup();
    const lines = Array.from(
      { length: 120 },
      (_, at) => `Line ${String(at + 1).padStart(3, "0")} of the project log.`,
    );
    lines[79] = "Line 080 mentions the zeppelin launch.";
    void (await scopedTestFiles(storage.files).write(
      "MEMORY.md",
      lines.join("\n"),
    ));
    const found = await search({ query: "zeppelin" });
    expect(found).toMatchObject({ results: [{ path: "MEMORY.md" }] });
    const { startLine, endLine } = (
      found as { results: [{ startLine: number; endLine: number }] }
    ).results[0];
    expect(startLine).toBeLessThanOrEqual(80);
    expect(endLine).toBeGreaterThanOrEqual(80);
    const passage = lines.slice(startLine - 1, endLine).join("\n");
    expect(passage.length).toBeLessThanOrEqual(
      limits.memorySearch.chunkTokens.value * 4,
    );
    expect(passage.length).toBeGreaterThan(
      limits.memorySearch.chunkTokens.value * 4 - 100,
    );
    const first = await search({ query: "Line 001", maxResults: 1 });
    const firstEnd = (first as { results: [{ endLine: number }] }).results[0]
      .endLine;
    const second = await search({
      query: `Line ${String(firstEnd + 1).padStart(3, "0")}`,
      maxResults: 1,
    });
    const overlap = lines
      .slice(
        (second as { results: [{ startLine: number }] }).results[0].startLine -
          1,
        firstEnd,
      )
      .join("\n");
    expect(overlap.length).toBeGreaterThan(0);
    expect(overlap.length).toBeLessThanOrEqual(
      limits.memorySearch.chunkOverlapTokens.value * 4,
    );
  });

  it("returns at most OpenClaw's 6 results by default, and takes maxResults, minScore and their aliases", async () => {
    const { storage, search } = setup();
    const files = scopedTestFiles(storage.files);
    for (const day of [10, 11, 12, 13, 14, 15, 16, 17])
      void (await files.write(
        `memory/2026-11-${day}.md`,
        `- Had tea on the ${day}th.\n`,
      ));
    const count = async (input: object) =>
      ((await search({ query: "tea", ...input })) as { results: unknown[] })
        .results.length;
    expect(limits.memorySearch.maxResults.value).toBe(6);
    expect(await count({})).toBe(6);
    expect(await count({ maxResults: 2 })).toBe(2);
    expect(await count({ max_results: 3 })).toBe(3);
    expect(await count({ limit: 4 })).toBe(4);
    expect(await search({ query: "tea", minScore: 2 })).toMatchObject({
      results: expect.arrayContaining([
        expect.objectContaining({ score: 1 }),
      ]) as unknown,
    });
    expect(
      (
        (await search({ query: "tea", min_score: 2 })) as {
          results: { score: number }[];
        }
      ).results.every(({ score }) => score === 1),
    ).toBe(true);
  });

  it("ranks by meaning with an embed function: 0.7 vector plus 0.3 keyword", async () => {
    const { session, search } = setup(conceptEmbed());
    await session().callTool("update_memory", {
      action: "replace_all",
      text: "- Drinks oolong every morning.\n",
    });
    await session().callTool("memory_append", {
      text: "- Drives an old car.",
    });
    expect(await search({ query: "favorite beverage" })).toEqual({
      mode: "hybrid",
      results: [
        expect.objectContaining({
          path: "MEMORY.md",
          score: limits.memorySearch.hybrid.vectorWeight.value,
        }),
      ],
    });
    expect(await search({ query: "oolong" })).toMatchObject({
      results: [
        {
          path: "MEMORY.md",
          score:
            limits.memorySearch.hybrid.vectorWeight.value +
            limits.memorySearch.hybrid.textWeight.value,
        },
      ],
    });
  });

  it("embeds a file again only when it changed", async () => {
    const embedded: string[] = [];
    const { session, search } = setup(conceptEmbed(embedded));
    await session().callTool("update_memory", {
      action: "replace_all",
      text: "- Drinks oolong.\n",
    });
    await search({ query: "tea" });
    expect(embedded).toEqual(["- Drinks oolong.", "tea"]);
    await search({ query: "car" });
    expect(embedded.slice(2)).toEqual(["car"]);
    await session().callTool("memory_append", { text: "- Drives a car." });
    await search({ query: "vehicle" });
    expect(embedded.slice(3)).toEqual(["- Drives a car.", "vehicle"]);
  });

  it("falls back to keyword search when the embed function fails", async () => {
    const { session, search } = setup(
      vi.fn(async () => Promise.reject(new Error("embedding service down"))),
    );
    await session().callTool("update_memory", {
      action: "replace_all",
      text: "- Drinks oolong.\n",
    });
    expect(await search({ query: "oolong" })).toMatchObject({
      mode: "keyword",
      results: [{ path: "MEMORY.md" }],
    });
  });

  it("keeps each user's memory apart", async () => {
    const { session, search } = setup();
    await session("u1").callTool("update_memory", {
      action: "replace_all",
      text: "- Drinks oolong.\n",
    });
    expect(await search({ query: "oolong" }, "u2")).toEqual({
      results: [],
      mode: "keyword",
    });
    expect(await search({ query: "oolong" }, "u1")).toMatchObject({
      results: [{ path: "MEMORY.md" }],
    });
  });

  it("keeps MEMORY.md out of memory_search and memory_get in a shared session, as it is kept out of the context", async () => {
    const { storage, session } = setup();
    await session().callTool("update_memory", {
      action: "replace_all",
      text: "- Salary is 90k.\n",
    });
    void (await scopedTestFiles(storage.files).write(
      "USER.md",
      "- Salary talks are private.\n",
    ));
    const shared = betterMemory({
      storage,
      plugins: [memoryFile(), memoryGet(), memorySearch()],
      logger: quiet,
    }).session({ sessionId: "room", userId: "u1", visibility: "shared" });
    const found = await shared.callTool("memory_search", { query: "salary" });
    expect(JSON.parse(found.text)).toMatchObject({
      results: [{ path: "USER.md" }],
    });
    expect(found.text).not.toContain("90k");
    const read = await shared.callTool("memory_get", { path: "MEMORY.md" });
    expect(JSON.parse(read.text)).toEqual({
      status: "not_found",
      path: "MEMORY.md",
      text: "",
    });
  });

  it("returns no wiki results and says session transcripts are not part of memory_search", async () => {
    const { search } = setup();
    expect(await search({ query: "x", corpus: "wiki" })).toEqual({
      results: [],
    });
    expect(await search({ query: "x", corpus: "sessions" })).toMatchObject({
      results: [],
      disabled: true,
    });
  });

  it("throws at startup when the storage index has no full-text search", () => {
    const { files, index } = inMemory();
    expect(() =>
      betterMemory({
        storage: {
          files,
          index: {
            ...index,
            capabilities: { ...index.capabilities, fulltext: false },
          },
        },
        plugins: [memorySearch()],
      }),
    ).toThrow(
      'Plugin "memorySearch" requires a storage index with fulltext search, and the storage index has none.',
    );
  });

  it("uses OpenClaw's memory_search description and input schema, verbatim", () => {
    const { session } = setup();
    const tool = session().tools.find(({ name }) => name === "memory_search");
    expect(tool?.inputSchema).toEqual(memorySearchSchema);
    const description = tool?.description ?? "";
    expect(description).not.toContain("${");
    const [before = "", rest = ""] = memorySearchDescription
      .slice(0, -1)
      .split("${search}");
    expect(
      description.startsWith(`${before}${memorySources.slice(0, -1)}`),
    ).toBe(true);
    expect(description).toContain(rest.slice(0, rest.indexOf("${")));
    for (const part of [
      sessionRecallGuidance,
      corpusOutcomeGuidance,
      citations,
    ])
      expect(description).toContain(part.slice(0, -1));
    expect(description.endsWith(citations.slice(0, -1))).toBe(true);
  });
});
