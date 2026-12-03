import { describe, expect, it } from "vitest";

import { betterMemory } from "../../../core/better-memory.ts";
import { type Visibility } from "../../../core/define-plugin.ts";
import { inMemory } from "../../../storage/in-memory/create-in-memory-storage.ts";
import { scopedTestFiles } from "../_utils/scoped-test-files.ts";
import framingMemory from "../upstream/prompts/framing-memory.md";
import agentsTemplate from "../upstream/templates/AGENTS.md";
import { memoryFile, type MemoryFileOptions } from "./memory-file.ts";

const contextFor = async (
  options: MemoryFileOptions,
  visibility: Visibility,
) => {
  const storage = inMemory();
  void (await scopedTestFiles(storage.files).write(
    "MEMORY.md",
    "Decided: ship on Fridays.\n",
  ));
  return betterMemory({ storage, plugins: [memoryFile(options)] })
    .session({ sessionId: "s1", userId: "u1", visibility })
    .sessionStart();
};

const injected = `${framingMemory.slice(0, -1)}\n\n## MEMORY.md\n\nDecided: ship on Fridays.`;

describe("openclaw.memoryFile", () => {
  it("injects MEMORY.md with OpenClaw's framing line in private sessions only, by default", async () => {
    expect(await contextFor({}, "private")).toBe(injected);
    expect(await contextFor({}, "shared")).toBe("");
  });

  it("follows the inject option", async () => {
    expect(await contextFor({ inject: "always" }, "shared")).toBe(injected);
    expect(await contextFor({ inject: "never" }, "private")).toBe("");
  });

  it("injects nothing when MEMORY.md is missing, since OpenClaw has no MEMORY.md template", async () => {
    expect(
      await betterMemory({ storage: inMemory(), plugins: [memoryFile()] })
        .session({ sessionId: "s1" })
        .sessionStart(),
    ).toBe("");
  });

  it("creates MEMORY.md with update_memory, and edits a passage of it", async () => {
    const storage = inMemory();
    const session = betterMemory({
      storage,
      plugins: [memoryFile({ scope: "group" })],
    }).session({
      sessionId: "s1",
      userId: "u1",
      groupId: "g1",
    });
    await session.callTool("update_memory", {
      action: "replace_all",
      text: "- Uses Postgres.\n",
    });
    await session.callTool("update_memory", {
      action: "replace",
      old_text: "Postgres",
      text: "SQLite",
    });
    expect(
      await scopedTestFiles(storage.files, { groupId: "g1" }, "group").read(
        "MEMORY.md",
      ),
    ).toMatchObject({
      value: { text: "- Uses SQLite.\n" },
    });
  });

  it("composes update_memory's description from AGENTS.md's MEMORY.md rules, naming our tools", () => {
    const start = agentsTemplate.indexOf(
      "### MEMORY.md - Durable Facts and Decisions",
    );
    const rules = agentsTemplate.slice(
      start,
      agentsTemplate.indexOf("\n\n### Write It Down", start),
    );
    expect(rules).toContain("Load **only in the main session**");
    expect(
      betterMemory({ storage: inMemory(), plugins: [memoryFile()] }).session({
        sessionId: "s1",
      }).tools[0]?.description,
    ).toBe(
      `Edit MEMORY.md: replace a passage, or rewrite the whole file.\n\n${rules.replace(
        "Read, edit, and update it freely",
        "Read (\`memory_get\`), edit, and update (\`update_memory\`) it freely",
      )}`,
    );
  });
});
