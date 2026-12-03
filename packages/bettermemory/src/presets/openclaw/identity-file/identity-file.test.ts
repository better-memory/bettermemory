import { describe, expect, it } from "vitest";

import { betterMemory } from "../../../core/better-memory.ts";
import { inMemory } from "../../../storage/in-memory/create-in-memory-storage.ts";
import { scopedTestFiles } from "../_utils/scoped-test-files.ts";
import identityTemplate from "../upstream/templates/IDENTITY.md";
import { identityFile } from "./identity-file.ts";

const seeded = identityTemplate.slice(
  identityTemplate.indexOf("# IDENTITY.md"),
);

const setup = () => {
  const storage = inMemory();
  const files = scopedTestFiles(storage.files);
  const memory = betterMemory({
    storage,
    plugins: [identityFile()],
    budget: 100_000,
  });
  return {
    files,
    storage,
    session: () => memory.session({ sessionId: "s1", userId: "u1" }),
  };
};

describe("openclaw.identityFile", () => {
  it("injects the seeded IDENTITY.md template under its heading when the file is missing", async () => {
    const { files, session } = setup();
    expect(await session().sessionStart()).toBe(
      `## IDENTITY.md\n\n${seeded.trimEnd()}`,
    );
    expect(await files.read("IDENTITY.md")).toMatchObject({
      value: null,
    });
  });

  it("replaces IDENTITY.md with set_identity and injects it in the next session", async () => {
    const { files, storage, session } = setup();
    expect(
      await session().callTool("set_identity", { text: "- **Name:** Ada\n" }),
    ).toEqual({
      text: "Updated IDENTITY.md.",
      isError: false,
    });
    expect(await files.read("IDENTITY.md")).toMatchObject({
      value: { text: "- **Name:** Ada\n" },
    });
    expect(
      await betterMemory({ storage, plugins: [identityFile()] })
        .session({ sessionId: "s2", userId: "u1" })
        .sessionStart(),
    ).toBe("## IDENTITY.md\n\n- **Name:** Ada");
  });

  it("composes set_identity's description from IDENTITY.md's form and its field-parsing note", () => {
    const description = setup().session().tools[0]?.description ?? "";
    const form = seeded.slice(0, seeded.indexOf("\n---\n")).trim();
    const parseNote =
      seeded
        .split("\n")
        .find((line) => line.startsWith("- Fields are parsed as")) ?? "";
    expect(parseNote).not.toBe("");
    expect(description).toBe(
      [
        "Rewrite IDENTITY.md with the full new text. Use this form:",
        form,
        parseNote,
      ].join("\n\n"),
    );
  });
});
