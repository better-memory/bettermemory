import { describe, expect, it } from "vitest";

import { betterMemory } from "../../../core/better-memory.ts";
import { createScopedFileStore } from "../../../core/scope/create-scoped-file-store.ts";
import { parseSessionIds } from "../../../core/scope/parse-session-ids.ts";
import { scopeRoot } from "../../../core/scope/scope-path.ts";
import { inMemory } from "../../../storage/in-memory/create-in-memory-storage.ts";
import { memoryFile } from "../memory-file/memory-file.ts";
import { userFile } from "../user-file/user-file.ts";
import { memoryTool } from "./memory-tool.ts";
import memoryFull from "../upstream/prompts/memory-error-full.md";
import retryCap from "../upstream/prompts/memory-error-retry-cap.md";
import refuseEmpty from "../upstream/prompts/memory-error-refuse-empty.md";
import batchSuffix from "../upstream/prompts/memory-error-batch-suffix.md";
import successNote from "../upstream/prompts/memory-success-note.md";

const setup = () => {
  const { files } = inMemory();
  const memory = betterMemory({
    storage: files,
    plugins: [memoryFile(), userFile(), memoryTool()],
  });
  const session = (sessionId: string) =>
    memory.session({ sessionId, userId: "u1" });
  const ids = parseSessionIds({ sessionId: "s1", userId: "u1" });
  if (!ids.ok) throw ids.error;
  const root = scopeRoot("user", ids.value);
  if (!root.ok) throw root.error;
  const user = createScopedFileStore(files, root.value);
  const seed = async (path: string, text: string) => {
    expect((await user.write(path, text)).ok).toBe(true);
  };
  const stored = async (path: string) => {
    const read = await user.read(path);
    return read.ok ? read.value?.text : undefined;
  };
  return { seed, session, stored };
};

const add = (target: "memory" | "user", content: string) => ({
  target,
  operations: [{ action: "add", content }],
});

const parsed = (text: string) =>
  JSON.parse(text.slice(text.indexOf("{"))) as Record<string, unknown>;

describe("hermes memory tool", () => {
  it("writes to storage at once but keeps this session's context frozen until the next session", async () => {
    const { session, stored } = setup();
    expect(await session("s1").sessionStart()).not.toContain("Prefers tea");
    const result = await session("s1").callTool(
      "memory",
      add("user", "Prefers tea"),
    );
    expect(result.isError).toBe(false);
    expect(await stored("USER.md")).toBe("Prefers tea");
    expect(await session("s1").sessionStart()).not.toContain("Prefers tea");
    expect(await session("s2").sessionStart()).toContain("Prefers tea");
  });

  it("answers success with usage and a terminal note, never the entries", async () => {
    const { seed, session } = setup();
    await seed("MEMORY.md", "Runs Ubuntu");
    const result = await session("s1").callTool("memory", {
      target: "memory",
      operations: [
        { action: "add", content: "Uses pnpm" },
        { action: "patch", old_text: "Ubuntu", content: "Debian" },
      ],
    });
    expect(parsed(result.text)).toEqual({
      success: true,
      done: true,
      target: "memory",
      usage: "1% \u2014 23/2,200 chars",
      entry_count: 2,
      message: "Applied 2 operation(s).",
      patched_entries: { 2: "Runs Ubuntu" },
      patched_entries_after: { 2: "Runs Debian" },
      note: successNote.slice(0, -1),
    });
  });

  it("rejects an add that overflows with Hermes's message and the current entries", async () => {
    const { seed, session, stored } = setup();
    const entries = ["a".repeat(700), "b".repeat(600)];
    await seed("USER.md", entries.join("\n\u00a7\n"));
    const result = await session("s1").callTool(
      "memory",
      add("user", "c".repeat(100)),
    );
    expect(result.isError).toBe(true);
    expect(result.text.startsWith("MemoryFullError: ")).toBe(true);
    expect(parsed(result.text)).toEqual({
      success: false,
      error: memoryFull
        .slice(0, -1)
        .replace("{self._char_count(target):,}", "1,303")
        .replace("{limit:,}", "1,375")
        .replace("{len(content)}", "100")
        .replaceAll("{over:,}", "31"),
      current_entries: entries,
      usage: "1,303/1,375",
    });
    expect(await stored("USER.md")).toBe(entries.join("\n\u00a7\n"));
  });

  it("lets one batch free room and add, checking only the final size", async () => {
    const { seed, session, stored } = setup();
    await seed(
      "USER.md",
      ["a".repeat(700), "b".repeat(600)].join("\n\u00a7\n"),
    );
    const result = await session("s1").callTool("memory", {
      target: "user",
      operations: [
        { action: "remove", old_text: "b".repeat(600) },
        { action: "add", content: "c".repeat(100) },
      ],
    });
    expect(result.isError).toBe(false);
    expect(await stored("USER.md")).toBe(
      ["a".repeat(700), "c".repeat(100)].join("\n\u00a7\n"),
    );
  });

  it("stops the model after the third failure in a turn, and resets on success and at turn end", async () => {
    const { session } = setup();
    const s1 = session("s1");
    const miss = {
      target: "memory",
      operations: [{ action: "remove", old_text: "nothing like this" }],
    };
    const done = async () =>
      parsed((await s1.callTool("memory", miss)).text)["done"];
    const failures = [
      await s1.callTool("memory", miss),
      await s1.callTool("memory", miss),
      await s1.callTool("memory", miss),
      await s1.callTool("memory", miss),
    ];
    expect(failures.map(({ text }) => parsed(text)["done"])).toEqual([
      undefined,
      undefined,
      undefined,
      true,
    ]);
    expect(parsed(failures[3]?.text ?? "")).toEqual({
      success: false,
      done: true,
      error: retryCap
        .slice(0, -1)
        .replace("{self._consolidation_failures}", "4"),
    });
    await s1.turnEnd({ messages: [] });
    expect([await done(), await done()]).toEqual([undefined, undefined]);
    await s1.callTool("memory", add("memory", "Uses pnpm"));
    expect([await done(), await done(), await done()]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(await done()).toBe(true);
  });

  it("names the closest entries when old_text matches none, and writes nothing", async () => {
    const { seed, session, stored } = setup();
    await seed("MEMORY.md", "Deploys with Fly.io\n\u00a7\nUses pnpm");
    const result = await session("s1").callTool("memory", {
      target: "memory",
      operations: [
        { action: "add", content: "Likes Rust" },
        { action: "remove", old_text: "Deploys with Heroku" },
      ],
    });
    expect(result.text.startsWith("NotFoundError: ")).toBe(true);
    expect(parsed(result.text)).toMatchObject({
      success: false,
      usage: "31/2,200",
      closest_entries: ["Deploys with Fly.io"],
    });
    expect(
      String(parsed(result.text)["error"]).endsWith(batchSuffix.slice(0, -1)),
    ).toBe(true);
    expect(await stored("MEMORY.md")).toBe(
      "Deploys with Fly.io\n\u00a7\nUses pnpm",
    );
  });

  it("matches old_text across straight and curly quotes", async () => {
    const { seed, session, stored } = setup();
    await seed("MEMORY.md", "User\u2019s laptop is a Mac");
    await session("s1").callTool("memory", {
      target: "memory",
      operations: [{ action: "remove", old_text: "User's laptop" }],
    });
    expect(await stored("MEMORY.md")).toBe("");
  });

  it("refuses a batch that would empty a non-empty store", async () => {
    const { seed, session } = setup();
    await seed("MEMORY.md", "One\n\u00a7\nTwo");
    const result = await session("s1").callTool("memory", {
      target: "memory",
      operations: [
        { action: "remove", old_text: "One" },
        { action: "remove", old_text: "Two" },
      ],
    });
    expect(parsed(result.text)["error"]).toBe(
      refuseEmpty.slice(0, -1).replace("{label}", "MEMORY.md") +
        batchSuffix.slice(0, -1),
    );
  });

  it("rejects the removed replace action with Hermes's message", async () => {
    const { session } = setup();
    const result = await session("s1").callTool("memory", {
      target: "memory",
      operations: [{ action: "replace", old_text: "a", content: "b" }],
    });
    expect(result.isError).toBe(true);
    expect(parsed(result.text)["error"]).toContain(
      "'replace' is not available; use 'patch'.",
    );
  });

  it("keeps a short free-form MEMORY.md as one entry, as Hermes reads it, and adds after it", async () => {
    const { seed, session, stored } = setup();
    const freeForm = "# MEMORY.md\n\n## Projects\n- Ships presets";
    await seed("MEMORY.md", freeForm);
    await session("s1").callTool("memory", add("memory", "Uses pnpm"));
    expect(await stored("MEMORY.md")).toBe(`${freeForm}\n\u00a7\nUses pnpm`);
  });

  it("converts a free-form MEMORY.md over the limit to entries on its first write, keeping code and tables", async () => {
    const { seed, session, stored } = setup();
    const filler = "Long note. ".repeat(220).trim();
    const freeForm = [
      "# MEMORY.md",
      "## Projects",
      "- Ships presets",
      filler,
      "```sh",
      "pnpm test",
      "```",
    ].join("\n");
    await seed("MEMORY.md", freeForm);
    const result = await session("s1").callTool("memory", {
      target: "memory",
      operations: [{ action: "remove", old_text: "Long note." }],
    });
    expect(result.isError).toBe(false);
    expect(await stored("MEMORY.md")).toBe(
      ["Projects: Ships presets", "Projects: ```sh\npnpm test\n```"].join(
        "\n\u00a7\n",
      ),
    );
  });

  it("keeps a multi-line entry it wrote itself intact on the next write", async () => {
    const { session, stored } = setup();
    const steps =
      "Deploy steps:\n```\npnpm build && pnpm deploy\n```\n| env | region |\n|---|---|\n| prod | eu |";
    await session("s1").callTool("memory", add("memory", steps));
    await session("s1").callTool("memory", add("memory", "Second fact."));
    expect(await stored("MEMORY.md")).toBe(`${steps}\n\u00a7\nSecond fact.`);
  });

  it("patches one span of an entry and reports it before and after", async () => {
    const { seed, session, stored } = setup();
    await seed("MEMORY.md", "Deploys on Fridays\n\u00a7\nUses pnpm");
    const result = await session("s1").callTool("memory", {
      target: "memory",
      operations: [
        { action: "patch", old_text: "Fridays", content: "Mondays" },
      ],
    });
    expect(parsed(result.text)).toMatchObject({
      success: true,
      patched_entries: { 1: "Deploys on Fridays" },
      patched_entries_after: { 1: "Deploys on Mondays" },
    });
    expect(await stored("MEMORY.md")).toBe(
      "Deploys on Mondays\n\u00a7\nUses pnpm",
    );
  });

  it("rejects a patch whose span repeats, a no-op patch and an ambiguous match with Hermes's messages, writing nothing", async () => {
    const { seed, session, stored } = setup();
    const before = "Port 1000\n\u00a7\nUses pnpm\n\u00a7\nUses pnpm workspaces";
    await seed("MEMORY.md", before);
    const patch = async (old_text: string, content: string) =>
      parsed(
        (
          await session("s1").callTool("memory", {
            target: "memory",
            operations: [{ action: "patch", old_text, content }],
          })
        ).text,
      ).error;
    expect(await patch("00", "11")).toBe(
      `Operation 1 (patch): '00' appears 2 times in the matched entry, and patch edits one span. Include more surrounding text so old_text occurs once.${batchSuffix.slice(0, -1)}`,
    );
    expect(await patch("1000", "1000")).toBe(
      `Operation 1 (patch): Patch is a no-op: '1000' -> '1000' leaves the entry unchanged.${batchSuffix.slice(0, -1)}`,
    );
    expect(await patch("Uses", "Likes")).toBe(
      `Operation 1 (patch): 'Uses' matched multiple distinct entries -- be more specific.${batchSuffix.slice(0, -1)}`,
    );
    expect(await stored("MEMORY.md")).toBe(before);
  });

  it("lets a remove-only batch shrink a store that is already over the limit", async () => {
    const { seed, session, stored } = setup();
    const big = "x".repeat(1500);
    await seed(
      "MEMORY.md",
      `${big}\n\u00a7\n${"y".repeat(1500)}\n\u00a7\nSmall`,
    );
    const result = await session("s1").callTool("memory", {
      target: "memory",
      operations: [{ action: "remove", old_text: "Small" }],
    });
    expect(result.isError).toBe(false);
    expect(await stored("MEMORY.md")).toBe(
      `${big}\n\u00a7\n${"y".repeat(1500)}`,
    );
  });

  it("keeps both writes when two sessions add to MEMORY.md at once", async () => {
    const { session, stored } = setup();
    const results = await Promise.all([
      session("s1").callTool("memory", add("memory", "From s1")),
      session("s2").callTool("memory", add("memory", "From s2")),
    ]);
    const saved = (await stored("MEMORY.md")) ?? "";
    expect(results.filter(({ isError }) => !isError)).toHaveLength(
      saved.split("\n\u00a7\n").length,
    );
    expect(
      results.filter(({ text }) => text.startsWith("StorageConflictError")),
    ).toHaveLength(2 - saved.split("\n\u00a7\n").length);
  });
});
