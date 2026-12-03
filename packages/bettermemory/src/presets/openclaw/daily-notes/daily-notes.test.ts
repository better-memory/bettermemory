import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { betterMemory } from "../../../core/better-memory.ts";
import { inMemory } from "../../../storage/in-memory/create-in-memory-storage.ts";
import { scopedTestFiles } from "../_utils/scoped-test-files.ts";
import limits from "../upstream/limits.json" with { type: "json" };
import notesContext from "../upstream/prompts/daily-notes-prelude.md";
import { dailyNotes } from "./daily-notes.ts";

const quoted = (path: string, content: string) =>
  [
    `[Untrusted daily memory: ${path}]`,
    "BEGIN_QUOTED_NOTES",
    "```text",
    content,
    "```",
    "END_QUOTED_NOTES",
  ].join("\n");

const setup = () => {
  const storage = inMemory();
  const files = scopedTestFiles(storage.files);
  const memory = betterMemory({ storage, plugins: [dailyNotes()] });
  return {
    files,
    session: (sessionId = "s1") => memory.session({ sessionId, userId: "u1" }),
  };
};

describe("openclaw.dailyNotes", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("injects today's and yesterday's notes as untrusted quoted notes after OpenClaw's context lines", async () => {
    const { files, session } = setup();
    void (await files.write("memory/2026-11-28.md", "Shipped v1.\n"));
    void (await files.write("memory/2026-11-27.md", "Planned v1.\n"));
    void (await files.write("memory/2026-11-26.md", "Too old.\n"));
    expect(await session().sessionStart()).toBe(
      [
        notesContext.slice(0, -1),
        quoted("memory/2026-11-28.md", "Shipped v1."),
        quoted("memory/2026-11-27.md", "Planned v1."),
      ].join("\n"),
    );
    expect(limits.dailyNotesPrelude.dailyMemoryDays.value).toBe(2);
  });

  it("injects nothing when there are no recent notes", async () => {
    const { files, session } = setup();
    void (await files.write("memory/2026-11-28.md", "  \n"));
    expect(await session().sessionStart()).toBe("");
  });

  it("cuts a long note before an emoji rather than through it", async () => {
    const { files, session } = setup();
    const maxChars = limits.dailyNotesPrelude.maxFileChars.value;
    void (await files.write(
      "memory/2026-11-28.md",
      `${"a".repeat(maxChars - 1)}\u{1F600} and more`,
    ));
    const context = await session().sessionStart();
    expect(context).toContain(`${"a".repeat(maxChars - 1)}\n...[truncated]...`);
    expect(context.isWellFormed()).toBe(true);
  });

  it("escapes triple backticks inside a note", async () => {
    const { files, session } = setup();
    void (await files.write("memory/2026-11-28.md", "```js\nrun()\n```"));
    expect(await session().sessionStart()).toContain(
      "\\`\\`\\`js\nrun()\n\\`\\`\\`\n```\nEND_QUOTED_NOTES",
    );
  });

  it("cuts a note at OpenClaw's per-note cap with OpenClaw's marker, and two capped notes fit the total cap", async () => {
    const { files, session } = setup();
    const perNote = limits.dailyNotesPrelude.maxFileChars.value;
    const total = limits.dailyNotesPrelude.maxTotalChars.value;
    void (await files.write("memory/2026-11-28.md", "a".repeat(perNote + 500)));
    const context = await session().sessionStart();
    expect(context).toContain(
      `${"a".repeat(perNote)}\n...[truncated]...\n\`\`\``,
    );
    expect(context).not.toContain("a".repeat(perNote + 1));
    expect(2 * (context.length - notesContext.length) + 1).toBeLessThanOrEqual(
      total,
    );
  });

  it("appends to today's note with memory_append, keeping what was there", async () => {
    const { files, session } = setup();
    void (await files.write("memory/2026-11-28.md", "- Morning standup"));
    expect(
      await session().callTool("memory_append", { text: "- Fixed the build" }),
    ).toEqual({
      text: "Appended to memory/2026-11-28.md.",
      isError: false,
    });
    await session().callTool("memory_append", { text: "- Lunch" });
    expect(await files.read("memory/2026-11-28.md")).toMatchObject({
      value: { text: "- Morning standup\n- Fixed the build\n- Lunch\n" },
    });
  });

  it("composes memory_append's description from AGENTS.md's daily-note lines, naming our tools", () => {
    const description = setup().session().tools[0]?.description;
    expect(description).toContain(
      "- **Daily notes:** `memory/YYYY-MM-DD.md` holds raw logs; add to it with `memory_append`.",
    );
    expect(description).toContain(
      '- Asked to "remember this": update the daily note (`memory_append`) or relevant file (`update_user`, `update_memory`).',
    );
    expect(description).not.toContain("create `memory/`");
  });
});
