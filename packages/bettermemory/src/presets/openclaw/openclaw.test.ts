import { describe, expect, it } from "vitest";

import { betterMemory } from "../../core/better-memory.ts";
import { inMemory } from "../../storage/in-memory/create-in-memory-storage.ts";
import { scopedTestFiles } from "./_utils/scoped-test-files.ts";
import { toolReferences } from "./_utils/tool-references.ts";
import { openclaw } from "./openclaw.ts";
import dailyNotesBlock from "./upstream/prompts/daily-notes-block.md";
import dailyNotesFileTruncatedMarker from "./upstream/prompts/daily-notes-file-truncated-marker.md";
import dailyNotesPrelude from "./upstream/prompts/daily-notes-prelude.md";
import framingMemory from "./upstream/prompts/framing-memory.md";
import framingSoul from "./upstream/prompts/framing-soul.md";
import framingUser from "./upstream/prompts/framing-user.md";
import memoryCitationsOn from "./upstream/prompts/memory-citations-on.md";
import memoryGetContinuationNoticeBudget from "./upstream/prompts/memory-get-continuation-notice-budget.md";
import memoryGetContinuationNotice from "./upstream/prompts/memory-get-continuation-notice.md";
import memoryGetReadOutcomeGuidance from "./upstream/prompts/memory-get-read-outcome-guidance.md";
import memoryGetDescription from "./upstream/prompts/memory-get.description.md";
import memoryGetSchema from "./upstream/prompts/memory-get.schema.json" with { type: "json" };
import memoryRecall from "./upstream/prompts/memory-recall.md";
import memorySearchCorpusOutcomeGuidance from "./upstream/prompts/memory-search-corpus-outcome-guidance.md";
import memorySearchSources from "./upstream/prompts/memory-search-sources.md";
import memorySearchDescription from "./upstream/prompts/memory-search.description.md";
import memorySearchSchema from "./upstream/prompts/memory-search.schema.json" with { type: "json" };
import memorySessionRecallGuidance from "./upstream/prompts/memory-session-recall-guidance.md";
import projectContextFileHeading from "./upstream/prompts/project-context-file-heading.md";
import sessionsHistoryDescription from "./upstream/prompts/sessions-history.description.md";
import sessionsHistoryParams from "./upstream/prompts/sessions-history.param-descriptions.json" with { type: "json" };
import sessionsSearchDescription from "./upstream/prompts/sessions-search.description.md";
import sessionsSearchParams from "./upstream/prompts/sessions-search.param-descriptions.json" with { type: "json" };
import truncationMarker from "./upstream/prompts/truncation-marker.md";
import agentsTemplate from "./upstream/templates/AGENTS.md";
import identityTemplate from "./upstream/templates/IDENTITY.md";
import soulTemplate from "./upstream/templates/SOUL.md";
import userTemplate from "./upstream/templates/USER.md";

const stringsIn = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : typeof value === "object" && value !== null
      ? Object.values(value).flatMap(stringsIn)
      : [];

const upstreamLines = stringsIn([
  dailyNotesBlock,
  dailyNotesFileTruncatedMarker,
  dailyNotesPrelude,
  framingMemory,
  framingSoul,
  framingUser,
  memoryCitationsOn,
  memoryGetContinuationNoticeBudget,
  memoryGetContinuationNotice,
  memoryGetReadOutcomeGuidance,
  memoryGetDescription,
  memoryGetSchema,
  memoryRecall,
  memorySearchCorpusOutcomeGuidance,
  memorySearchSources,
  memorySearchDescription,
  memorySearchSchema,
  memorySessionRecallGuidance,
  projectContextFileHeading,
  sessionsHistoryDescription,
  sessionsHistoryParams,
  sessionsSearchDescription,
  sessionsSearchParams,
  truncationMarker,
  agentsTemplate,
  identityTemplate,
  soulTemplate,
  userTemplate,
]).flatMap((text) => text.split("\n"));

const upstreamLinePatterns = upstreamLines
  .map((line) => line.split(/\$\{[^}]*\}/u))
  .filter((parts) => parts.length > 1 && parts.join("").trim().length >= 2)
  .map(
    (parts) =>
      new RegExp(
        `^${parts
          .map((part) => part.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&"))
          .join(".+")}$`,
        "u",
      ),
  );

const bettermemorySentences = new Set([
  "Edit SOUL.md: replace a passage, or rewrite the whole file.",
  "Edit USER.md: replace a passage, or rewrite the whole file.",
  "Edit MEMORY.md: replace a passage, or rewrite the whole file.",
  "Rewrite IDENTITY.md with the full new text. Use this form:",
  "Append text to today's daily note, memory/YYYY-MM-DD.md. Append only: earlier lines are never changed.",
  "replace_all: text becomes the whole file. replace: old_text is swapped for text.",
  "The new text.",
  "For replace: the exact passage to swap out. It must appear in the file once.",
  "The whole new IDENTITY.md.",
  "The text to append.",
]);

const transcripts = { source: "bettermemory" } as const;

const seed = async () => {
  const storage = inMemory();
  const files = scopedTestFiles(storage.files);
  void (await files.write("SOUL.md", "Soul text."));
  void (await files.write("IDENTITY.md", "Identity text."));
  void (await files.write("USER.md", "- Prefer tea."));
  void (await files.write("MEMORY.md", "Memory text."));
  void (await files.write(
    `memory/${new Date().toISOString().slice(0, 10)}.md`,
    "Daily text.",
  ));
  return storage;
};

describe("openclaw()", () => {
  it("bundles the file-based OpenClaw plugins in upstream order", () => {
    expect(openclaw().map((plugin) => plugin.id)).toEqual([
      "memoryGuidance",
      "soulFile",
      "identityFile",
      "userFile",
      "memoryFile",
      "dailyNotes",
      "memoryGet",
      "memorySearch",
      "sessionSearch",
    ]);
    expect(
      betterMemory({ storage: inMemory(), plugins: [openclaw()], transcripts })
        .session({ sessionId: "s1" })
        .tools.map((tool) => tool.name),
    ).toEqual([
      "update_soul",
      "set_identity",
      "update_user",
      "update_memory",
      "memory_append",
      "memory_get",
      "memory_search",
      "sessions_search",
    ]);
  });

  it("records and searches past sessions when transcripts are omitted", async () => {
    const memory = betterMemory({ storage: inMemory(), plugins: [openclaw()] });
    await memory.session({ sessionId: "s1", userId: "u1" }).turnEnd({
      messages: [{ role: "user", text: "We picked Postgres for billing." }],
    });
    const result = await memory
      .session({ sessionId: "s2", userId: "u1" })
      .callTool("sessions_search", { query: "billing" });
    expect(JSON.parse(result.text)).toMatchObject({
      results: [
        { sessionId: "s1", snippet: "We picked Postgres for billing." },
      ],
    });
  });

  it("throws at startup with transcripts turned off, and leaves sessionSearch out when asked", () => {
    expect(() =>
      betterMemory({
        storage: inMemory(),
        plugins: [openclaw()],
        transcripts: false,
      }),
    ).toThrow(
      'Plugin "sessionSearch" requires a transcript source, and transcripts are turned off: remove transcripts: false (or source: false), or remove the plugin.',
    );
    expect(
      betterMemory({
        storage: inMemory(),
        plugins: [openclaw({ sessionSearch: false })],
      })
        .session({ sessionId: "s1" })
        .tools.map((tool) => tool.name),
    ).not.toContain("sessions_search");
  });

  it("recalls a remembered fact with memory_search and a past session with sessions_search", async () => {
    const memory = betterMemory({
      storage: inMemory(),
      plugins: [openclaw()],
      transcripts,
    });
    const first = memory.session({ sessionId: "s1", userId: "u1" });
    await first.callTool("update_memory", {
      action: "replace_all",
      text: "- The cat is called Miso.\n",
    });
    await first.turnEnd({
      messages: [{ role: "user", text: "Book the vet for Miso on Tuesday." }],
    });
    const second = memory.session({ sessionId: "s2", userId: "u1" });
    expect(
      JSON.parse(
        (await second.callTool("memory_search", { query: "cat" })).text,
      ),
    ).toMatchObject({ results: [{ path: "MEMORY.md", startLine: 1 }] });
    expect(
      JSON.parse(
        (await second.callTool("sessions_search", { query: "vet" })).text,
      ),
    ).toMatchObject({ results: [{ sessionId: "s1" }] });
  });

  it("orders session-start context as OpenClaw does: AGENTS memory rules, SOUL, IDENTITY, USER, MEMORY, Memory Recall, daily notes", async () => {
    const context = await betterMemory({
      storage: await seed(),
      plugins: [openclaw()],
      transcripts,
      budget: 100_000,
    })
      .session({ sessionId: "s1", userId: "u1" })
      .sessionStart();
    const positions = [
      "## Memory\n",
      "\n## SOUL.md\n",
      "\n## IDENTITY.md\n",
      "\n## USER.md\n",
      "\n## MEMORY.md\n",
      "## Memory Recall",
      "Daily text.",
    ].map((marker) => context.indexOf(marker));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual(positions.toSorted((a, b) => a - b));
  });

  it("drops MEMORY.md from shared sessions", async () => {
    const context = await betterMemory({
      storage: await seed(),
      plugins: [openclaw()],
      transcripts,
    })
      .session({ sessionId: "s1", userId: "u1", visibility: "shared" })
      .sessionStart();
    expect(context).toContain("## USER.md");
    expect(context).not.toContain("Memory text.");
  });

  it("lets a later plugin with the same id replace the preset's", async () => {
    const storage = inMemory();
    const session = betterMemory({
      storage,
      plugins: [openclaw(), openclaw.soulFile({ scope: "global" })],
      transcripts,
    }).session({ sessionId: "s1", userId: "u1" });
    await session.callTool("update_soul", {
      action: "replace_all",
      text: "One soul for everyone.",
    });
    expect(
      await scopedTestFiles(storage.files, {}, "global").read("SOUL.md"),
    ).toMatchObject({
      value: { text: "One soul for everyone." },
    });
  });

  it("says nothing upstream doesn't say, apart from the listed bettermemory sentences and tool names", async () => {
    const storage = inMemory();
    void (await scopedTestFiles(storage.files).write(
      `memory/${new Date().toISOString().slice(0, 10)}.md`,
      "## Memory",
    ));
    const session = betterMemory({
      storage,
      plugins: [openclaw()],
      transcripts,
      budget: 100_000,
    }).session({ sessionId: "s1", userId: "u1" });
    const parameterDescriptions = session.tools.flatMap(({ inputSchema }) =>
      Object.values(
        (
          inputSchema as {
            properties?: Record<string, { description?: string }>;
          }
        ).properties ?? {},
      ).flatMap(({ description }) =>
        description === undefined ? [] : [description],
      ),
    );
    const said = [
      await session.sessionStart(),
      ...session.tools.map(({ description }) => description),
      ...parameterDescriptions,
    ]
      .flatMap((text) => text.split("\n"))
      .filter((line) => line.trim() !== "")
      .map((line) =>
        toolReferences.reduce(
          (text, [upstream, ours]) => text.replace(ours, () => upstream),
          line,
        ),
      );
    expect(
      said.filter(
        (line) =>
          !bettermemorySentences.has(line) &&
          !upstreamLines.includes(line) &&
          !upstreamLinePatterns.some((pattern) => pattern.test(line)),
      ),
    ).toEqual([]);
  });

  it("matches the vendored upstream text: session-start context and tools (the snapshot diff is the review on an upstream bump)", async () => {
    const session = betterMemory({
      storage: inMemory(),
      plugins: [openclaw()],
      transcripts,
      budget: 100_000,
    }).session({ sessionId: "s1", userId: "u1" });
    expect(await session.sessionStart()).toMatchSnapshot();
    expect(session.tools).toMatchSnapshot();
  });
});
