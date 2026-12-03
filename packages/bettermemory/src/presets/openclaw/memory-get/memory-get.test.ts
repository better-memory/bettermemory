import { describe, expect, it } from "vitest";

import { betterMemory } from "../../../core/better-memory.ts";
import { inMemory } from "../../../storage/in-memory/create-in-memory-storage.ts";
import { scopedTestFiles } from "../_utils/scoped-test-files.ts";
import memoryGetDescription from "../upstream/prompts/memory-get.description.md";
import memoryGetSchema from "../upstream/prompts/memory-get.schema.json" with { type: "json" };
import { memoryGet } from "./memory-get.ts";

const setup = async (stored: Record<string, string> = {}) => {
  const storage = inMemory();
  const files = scopedTestFiles(storage.files);
  for (const [path, text] of Object.entries(stored))
    void (await files.write(path, text));
  const session = betterMemory({
    storage,
    plugins: [memoryGet()],
  }).session({ sessionId: "s1", userId: "u1" });
  return async (input: object) => {
    const result = await session.callTool("memory_get", input);
    return result.isError ? result : (JSON.parse(result.text) as unknown);
  };
};

describe("openclaw.memoryGet", () => {
  it("uses OpenClaw's memory_get description with its placeholders filled from the vendored guidance", async () => {
    const tool = betterMemory({
      storage: inMemory(),
      plugins: [memoryGet()],
    }).session({ sessionId: "s1" }).tools[0];
    expect(tool?.name).toBe("memory_get");
    expect(tool?.description).not.toContain("${");
    const [before, after] = memoryGetDescription.slice(0, -1).split("${files}");
    expect(
      tool?.description.startsWith(
        `${before}MEMORY.md, USER.md, Markdown files recursively under memory/`,
      ),
    ).toBe(true);
    expect(tool?.description).toContain((after ?? "").split("${")[0]);
    expect(
      tool?.description.endsWith(
        "Citations: include Source: <path#line> when it helps the user verify memory snippets.",
      ),
    ).toBe(true);
  });

  it("uses OpenClaw's memory_get input schema exactly", () => {
    expect(
      betterMemory({ storage: inMemory(), plugins: [memoryGet()] }).session({
        sessionId: "s1",
      }).tools[0]?.inputSchema,
    ).toEqual(memoryGetSchema);
  });

  it("reads the requested lines of a memory file", async () => {
    const get = await setup({ "MEMORY.md": "one\ntwo\nthree\nfour\n" });
    expect(await get({ path: "MEMORY.md", from: 2, lines: 2 })).toEqual({
      status: "ok",
      text: "two\nthree\n\n[More content available. Use from=4 to continue.]",
      path: "MEMORY.md",
      from: 2,
      lines: 2,
      truncated: true,
      nextFrom: 4,
    });
    expect(await get({ path: "memory/2026-11-28.md" })).toEqual({
      status: "not_found",
      path: "memory/2026-11-28.md",
      text: "",
    });
  });

  it("returns the whole file when it is short, with no continuation", async () => {
    const get = await setup({ "memory/2026-11-28.md": "- note\n" });
    expect(await get({ path: "memory/2026-11-28.md" })).toEqual({
      status: "ok",
      text: "- note",
      path: "memory/2026-11-28.md",
      from: 1,
      lines: 1,
    });
  });

  it("stops at OpenClaw's 120-line default and 12,000-character excerpt cap", async () => {
    const lines = Array.from({ length: 200 }, (_, at) => `line ${at + 1}`).join(
      "\n",
    );
    expect(
      await (
        await setup({ "USER.md": lines })
      )({ path: "USER.md" }),
    ).toMatchObject({ lines: 120, nextFrom: 121 });
    const wide = Array.from({ length: 10 }, () => "w".repeat(5000)).join("\n");
    expect(
      await (
        await setup({ "MEMORY.md": wide })
      )({ path: "MEMORY.md" }),
    ).toMatchObject({ lines: 2, nextFrom: 3 });
  });

  it("only reads memory files", async () => {
    const get = await setup({ "SOUL.md": "secret persona" });
    expect(await get({ path: "SOUL.md" })).toEqual({
      status: "not_found",
      path: "SOUL.md",
      text: "",
    });
    expect(await get({ path: "../users/u2/MEMORY.md" })).toEqual({
      status: "not_found",
      path: "../users/u2/MEMORY.md",
      text: "",
    });
  });

  it("rejects input outside OpenClaw's schema", async () => {
    const get = await setup();
    expect(await get({ path: "MEMORY.md", from: 0 })).toMatchObject({
      isError: true,
    });
    expect(await get({ path: "MEMORY.md", extra: true })).toMatchObject({
      isError: true,
    });
  });
});
