import { describe, expect, it } from "vitest";

import { betterMemory } from "../../../core/better-memory.ts";
import { inMemory } from "../../../storage/in-memory/create-in-memory-storage.ts";
import { scopedTestFiles } from "../_utils/scoped-test-files.ts";
import limits from "../upstream/limits.json" with { type: "json" };
import framingSoul from "../upstream/prompts/framing-soul.md";
import soulTemplate from "../upstream/templates/SOUL.md";
import { soulFile } from "./soul-file.ts";

const seeded = soulTemplate.slice(soulTemplate.indexOf("# SOUL.md"));

const setup = (plugin = soulFile()) => {
  const storage = inMemory();
  const files = scopedTestFiles(storage.files);
  const memory = betterMemory({
    storage,
    plugins: [plugin],
    budget: 100_000,
  });
  const session = (sessionId = "s1") =>
    memory.session({ sessionId, userId: "u1" });
  return { files, storage, session };
};

describe("openclaw.soulFile", () => {
  it("injects OpenClaw's SOUL framing line and the seeded template when SOUL.md is missing, without writing it", async () => {
    const { files, session } = setup();
    expect(await session().sessionStart()).toBe(
      `${framingSoul.slice(0, -1)}\n\n## SOUL.md\n\n${seeded.trimEnd()}`,
    );
    expect(await files.read("SOUL.md")).toMatchObject({ value: null });
  });

  it("injects the stored SOUL.md once it exists", async () => {
    const { files, session } = setup();
    void (await files.write("SOUL.md", "Be terse.\n"));
    expect(await session().sessionStart()).toContain("## SOUL.md\n\nBe terse.");
  });

  it("truncates a SOUL.md over OpenClaw's per-file cap with OpenClaw's own marker", async () => {
    const { files, session } = setup();
    const cap = limits.bootstrap.perFileMaxChars.value;
    void (await files.write("SOUL.md", `${"a".repeat(cap)}${"z".repeat(cap)}`));
    const text =
      (await session().sessionStart()).split("## SOUL.md\n\n")[1] ?? "";
    expect(text.length).toBeLessThanOrEqual(cap);
    expect(
      /^a+\n\n\[\.\.\.truncated, read SOUL\.md for full content\.\.\.\]\n…\(truncated SOUL\.md: kept \d+\+\d+ chars of 40000\)…\n\nz+$/.test(
        text,
      ),
    ).toBe(true);
    const [, head, tail] = /kept (\d+)\+(\d+)/.exec(text) ?? [];
    expect(/^a+/.exec(text)?.[0].length).toBe(Number(head));
    expect(/z+$/.exec(text)?.[0].length).toBe(Number(tail));
  });

  it("rewrites the whole file with replace_all", async () => {
    const { files, session } = setup();
    expect(
      await session().callTool("update_soul", {
        action: "replace_all",
        text: "New soul.\n",
      }),
    ).toEqual({ text: "Updated SOUL.md.", isError: false });
    expect(await files.read("SOUL.md")).toMatchObject({
      value: { text: "New soul.\n" },
    });
  });

  it("replaces a passage of the seeded template when SOUL.md is missing", async () => {
    const { files, session } = setup();
    await session().callTool("update_soul", {
      action: "replace",
      old_text: "Concise when needed, thorough when it matters.",
      text: "Always brief.",
    });
    const stored = await files.read("SOUL.md");
    expect(stored.ok && stored.value?.text).toBe(
      seeded.replace(
        "Concise when needed, thorough when it matters.",
        "Always brief.",
      ),
    );
  });

  it("rejects a replace whose passage is missing, repeated or not given", async () => {
    const { files, session } = setup();
    void (await files.write("SOUL.md", "one two two"));
    const call = (input: object) => session().callTool("update_soul", input);
    expect(
      await call({ action: "replace", old_text: "three", text: "x" }),
    ).toEqual({
      text: "NotFoundError: old_text was not found in SOUL.md. Copy the passage exactly as it appears in the file.",
      isError: true,
    });
    expect(
      await call({ action: "replace", old_text: "two", text: "x" }),
    ).toEqual({
      text: "InvalidInputError: old_text appears 2 times in SOUL.md. Include more of the surrounding text so it appears once.",
      isError: true,
    });
    expect(await call({ action: "replace", text: "x" })).toEqual({
      text: 'InvalidInputError: old_text is required when action is "replace". To rewrite the whole file, use "replace_all".',
      isError: true,
    });
    expect(await files.read("SOUL.md")).toMatchObject({
      value: { text: "one two two" },
    });
  });

  it("composes update_soul's description from SOUL.md's own wording about changing the file", () => {
    const { session } = setup();
    expect(
      session().tools.find((tool) => tool.name === "update_soul")?.description,
    ).toBe(
      [
        "Edit SOUL.md: replace a passage, or rewrite the whole file.",
        "If you change this file, tell the user \u2014 it's your soul, and they should know.",
        "_This file is yours to evolve. As you learn who you are, update it._",
      ].join("\n\n"),
    );
    expect(soulTemplate).toContain(
      "If you change this file, tell the user \u2014 it's your soul, and they should know.\n",
    );
    expect(soulTemplate).toContain(
      "\n_This file is yours to evolve. As you learn who you are, update it._\n",
    );
  });

  it("stores SOUL.md at the scope it is given", async () => {
    const { storage, session } = setup(soulFile({ scope: "global" }));
    await session().callTool("update_soul", {
      action: "replace_all",
      text: "Shared.",
    });
    expect(
      await scopedTestFiles(storage.files, {}, "global").read("SOUL.md"),
    ).toMatchObject({
      value: { text: "Shared." },
    });
  });
});
