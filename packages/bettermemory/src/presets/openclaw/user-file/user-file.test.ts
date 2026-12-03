import { describe, expect, it } from "vitest";

import { betterMemory } from "../../../core/better-memory.ts";
import { inMemory } from "../../../storage/in-memory/create-in-memory-storage.ts";
import { scopedTestFiles } from "../_utils/scoped-test-files.ts";
import limits from "../upstream/limits.json" with { type: "json" };
import framingUser from "../upstream/prompts/framing-user.md";
import agentsTemplate from "../upstream/templates/AGENTS.md";
import userTemplate from "../upstream/templates/USER.md";
import { userFile } from "./user-file.ts";

const setup = () => {
  const storage = inMemory();
  const files = scopedTestFiles(storage.files);
  const memory = betterMemory({
    storage,
    plugins: [userFile()],
    budget: 100_000,
  });
  return {
    files,
    session: () => memory.session({ sessionId: "s1", userId: "u1" }),
  };
};

describe("openclaw.userFile", () => {
  it("injects OpenClaw's USER framing line and the seeded template when USER.md is missing", async () => {
    const { session } = setup();
    expect(await session().sessionStart()).toBe(
      `${framingUser.slice(0, -1)}\n\n## USER.md\n\n${userTemplate.slice(userTemplate.indexOf("# USER.md")).trimEnd()}`,
    );
  });

  it("caps USER.md at OpenClaw's 4,000 characters with OpenClaw's truncation marker", async () => {
    const { files, session } = setup();
    expect(limits.bootstrap.userMdMaxChars.value).toBe(4000);
    void (await files.write("USER.md", `- Prefer tea.\n${"x".repeat(5000)}`));
    const text =
      (await session().sessionStart()).split("## USER.md\n\n")[1] ?? "";
    expect(text.length).toBeLessThanOrEqual(4000);
    expect(text).toContain("[...truncated, read USER.md for full content...]");
    expect(text).toContain("chars of 5014)…");
    expect(text.startsWith("- Prefer tea.")).toBe(true);
  });

  it("replaces a directive in place with update_user", async () => {
    const { files, session } = setup();
    void (await files.write("USER.md", "- Prefer tea.\n- Never use emoji.\n"));
    expect(
      await session().callTool("update_user", {
        action: "replace",
        old_text: "- Prefer tea.",
        text: "- Prefer coffee.",
      }),
    ).toEqual({ text: "Updated USER.md.", isError: false });
    expect(await files.read("USER.md")).toMatchObject({
      value: { text: "- Prefer coffee.\n- Never use emoji.\n" },
    });
  });

  it("composes update_user's description from AGENTS.md's USER.md rules, verbatim", () => {
    const start = agentsTemplate.indexOf(
      "### USER.md - Durable User Directives",
    );
    const rules = agentsTemplate.slice(
      start,
      agentsTemplate.indexOf("\n\n### MEMORY.md", start),
    );
    expect(rules).toContain("4,000-character prompt budget");
    expect(setup().session().tools[0]?.description).toBe(
      `Edit USER.md: replace a passage, or rewrite the whole file.\n\n${rules}`,
    );
  });
});
