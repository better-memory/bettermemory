import { describe, expect, it } from "vitest";

import { betterMemory } from "../../core/better-memory.ts";
import { createScopedFileStore } from "../../core/scope/create-scoped-file-store.ts";
import { parseSessionIds } from "../../core/scope/parse-session-ids.ts";
import { scopeRoot } from "../../core/scope/scope-path.ts";
import { inMemory } from "../../storage/in-memory/create-in-memory-storage.ts";
import { userProfile } from "../user-profile/user-profile.ts";
import { notes } from "./notes.ts";

describe("notes", () => {
  it("injects saved notes next to the user profile without mixing the files", async () => {
    const { files } = inMemory();
    const memory = betterMemory({
      storage: files,
      plugins: [userProfile(), notes()],
    });
    const session = memory.session({ sessionId: "s1", userId: "alice" });
    expect(
      await session.callTool("update_notes", {
        action: "replace_all",
        text: "We chose Postgres over MySQL for JSONB.",
      }),
    ).toEqual({
      text: "Saved NOTES.md (39/4000 characters).",
      isError: false,
    });
    await session.callTool("update_user_profile", {
      action: "replace_all",
      text: "Prefers short answers.",
    });
    const ids = parseSessionIds({ sessionId: "read", userId: "alice" });
    if (!ids.ok) throw ids.error;
    const root = scopeRoot("user", ids.value);
    if (!root.ok) throw root.error;
    const alice = createScopedFileStore(files, root.value);
    expect(await alice.list()).toMatchObject({
      value: ["NOTES.md", "USER_PROFILE.md"],
    });
    expect(await alice.read("NOTES.md")).toMatchObject({
      value: { text: "We chose Postgres over MySQL for JSONB." },
    });

    const context = await memory
      .session({ sessionId: "s2", userId: "alice" })
      .sessionStart();
    expect(context).toMatch(
      /^## User profile\n[^]*Prefers short answers\.\n\n## Notes\n[^]*We chose Postgres over MySQL for JSONB\.$/,
    );
  });

  it("rejects a write over its 4,000-character default", async () => {
    const result = await betterMemory({
      storage: inMemory(),
      plugins: [notes()],
    })
      .session({ sessionId: "s1", userId: "alice" })
      .callTool("update_notes", {
        action: "replace_all",
        text: "x".repeat(4_001),
      });
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/^MemoryFullError: NOTES\.md would be 4001 /);
  });
});
