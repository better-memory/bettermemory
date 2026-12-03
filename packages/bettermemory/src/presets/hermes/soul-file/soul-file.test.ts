import { expect, it } from "vitest";

import { betterMemory } from "../../../core/better-memory.ts";
import { createScopedFileStore } from "../../../core/scope/create-scoped-file-store.ts";
import { parseSessionIds } from "../../../core/scope/parse-session-ids.ts";
import { scopeRoot } from "../../../core/scope/scope-path.ts";
import { inMemory } from "../../../storage/in-memory/create-in-memory-storage.ts";
import defaultIdentity from "../upstream/prompts/default-identity.md";
import { soulFile } from "./soul-file.ts";

const ids = parseSessionIds({ sessionId: "s1", userId: "u1" });
if (!ids.ok) throw ids.error;
const root = scopeRoot("user", ids.value);
if (!root.ok) throw root.error;

const contextWith = async (soul?: string) => {
  const { files } = inMemory();
  if (soul !== undefined)
    expect(
      (await createScopedFileStore(files, root.value).write("SOUL.md", soul))
        .ok,
    ).toBe(true);
  return betterMemory({ storage: files, plugins: [soulFile()] })
    .session({ sessionId: "s1", userId: "u1" })
    .sessionStart();
};

it("injects SOUL.md as is, with no framing line", async () => {
  expect(await contextWith("\n# Pirate\n\nTalk like a pirate.\n")).toBe(
    "# Pirate\n\nTalk like a pirate.",
  );
});

it("falls back to Hermes's default identity when SOUL.md is missing or blank", async () => {
  expect(await contextWith()).toBe(defaultIdentity.slice(0, -1));
  expect(await contextWith("  \n")).toBe(defaultIdentity.slice(0, -1));
});
