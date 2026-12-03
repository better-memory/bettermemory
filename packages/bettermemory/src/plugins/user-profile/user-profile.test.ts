import { describe, expect, expectTypeOf, it } from "vitest";

import { betterMemory } from "../../core/better-memory.ts";
import { type SessionOptions } from "../../core/create-session.ts";
import { type ToolSpec } from "../../core/define-plugin.ts";
import { createScopedFileStore } from "../../core/scope/create-scoped-file-store.ts";
import { parseSessionIds } from "../../core/scope/parse-session-ids.ts";
import { type Scope, scopeRoot } from "../../core/scope/scope-path.ts";
import { inMemory } from "../../storage/in-memory/create-in-memory-storage.ts";
import { type FileEditInput } from "../_utils/injected-file.ts";
import { userProfile } from "./user-profile.ts";

const setup = (plugin = userProfile()) => {
  const { files } = inMemory();
  const memory = betterMemory({ storage: files, plugins: [plugin] });
  const session = (options: Partial<SessionOptions> = {}) =>
    memory.session({ sessionId: "s1", userId: "alice", ...options });
  const stored = async (
    path: string,
    ids: object = { userId: "alice" },
    scope: Scope = "user",
  ) => {
    const parsed = parseSessionIds({ sessionId: "read", ...ids });
    if (!parsed.ok) throw parsed.error;
    const root = scopeRoot(scope, parsed.value);
    if (!root.ok) throw root.error;
    const read = await createScopedFileStore(files, root.value).read(path);
    return read.ok ? read.value?.text : read.error._tag;
  };
  return { stored, session };
};

describe("userProfile", () => {
  it("injects what was saved into the next session", async () => {
    const { stored, session } = setup();
    expect(await session().sessionStart()).toBe("");
    expect(
      await session().callTool("update_user_profile", {
        action: "replace_all",
        text: "Prefers short answers.",
      }),
    ).toEqual({
      text: "Saved USER_PROFILE.md (22/2000 characters).",
      isError: false,
    });
    expect(await stored("USER_PROFILE.md")).toBe("Prefers short answers.");
    const context = await session({ sessionId: "s2" }).sessionStart();
    expect(context).toMatch(/^## User profile\n/);
    expect(context).toContain("\n\nPrefers short answers.");
  });

  it("replaces text that appears exactly once and rejects anything else", async () => {
    const { stored, session } = setup();
    const call = (input: unknown) =>
      session().callTool("update_user_profile", input);
    await call({
      action: "replace_all",
      text: "Name: Alice.\nLikes tea.\nLikes tea in the morning.",
    });

    const rejected = [
      await call({ action: "replace", old_text: "Likes", text: "Loves" }),
      await call({ action: "replace", old_text: "coffee", text: "x" }),
      await call({ action: "replace", text: "x" }),
    ];
    expect(rejected.map(({ isError }) => isError)).toEqual([true, true, true]);
    expect(
      rejected.map(({ text }) => text.slice(0, text.indexOf("."))),
    ).toEqual([
      "InvalidInputError: old_text appears 2 times in USER_PROFILE",
      "NotFoundError: old_text does not appear in USER_PROFILE",
      "InvalidInputError: replace needs old_text: the exact text in USER_PROFILE",
    ]);
    expect(
      await call({
        action: "replace",
        old_text: "Name: Alice.",
        text: "Name: Alice ($USER).",
      }),
    ).toMatchObject({ isError: false });
    expect(await stored("USER_PROFILE.md")).toBe(
      "Name: Alice ($USER).\nLikes tea.\nLikes tea in the morning.",
    );
  });

  it("rejects a write over maxChars and keeps the file as it was", async () => {
    const { stored, session } = setup(userProfile({ maxChars: 20 }));
    await session().callTool("update_user_profile", {
      action: "replace_all",
      text: "Likes tea.",
    });
    expect(
      await session().callTool("update_user_profile", {
        action: "replace",
        old_text: "tea.",
        text: "tea, coffee and cocoa.",
      }),
    ).toEqual({
      text: "MemoryFullError: USER_PROFILE.md would be 28 characters, over its 20-character limit. Nothing was written. Condense it: merge related lines and drop what no longer holds, then rewrite it with replace_all in under 20 characters.",
      isError: true,
    });
    expect(await stored("USER_PROFILE.md")).toBe("Likes tea.");
  });

  it("keeps each user's profile separate", async () => {
    const { stored, session } = setup();
    await session().callTool("update_user_profile", {
      action: "replace_all",
      text: "Alice likes tea.",
    });
    await session({ sessionId: "s2", userId: "bob" }).callTool(
      "update_user_profile",
      { action: "replace_all", text: "Bob likes coffee." },
    );
    const alice = await session({ sessionId: "s3" }).sessionStart();
    const bob = await session({
      sessionId: "s4",
      userId: "bob",
    }).sessionStart();
    expect(alice).toContain("Alice likes tea.");
    expect(alice).not.toContain("Bob");
    expect(bob).toContain("Bob likes coffee.");
    expect(bob).not.toContain("Alice");
    expect(await stored("USER_PROFILE.md")).toBe("Alice likes tea.");
    expect(await stored("USER_PROFILE.md", { userId: "bob" })).toBe(
      "Bob likes coffee.",
    );
  });

  it("stores the file at the configured scope and path", async () => {
    const { stored, session } = setup(
      userProfile({ scope: "group", path: "people/PROFILE.md" }),
    );
    await session({ groupId: "team" }).callTool("update_user_profile", {
      action: "replace_all",
      text: "Prefers Slack.",
    });
    expect(
      await stored(
        "people/PROFILE.md",
        { userId: "alice", groupId: "team" },
        "group",
      ),
    ).toBe("Prefers Slack.");
  });

  it("does not inject the profile into a shared session but still lets the model edit it", async () => {
    const { stored, session } = setup();
    const shared = { visibility: "shared" } as const;
    expect(
      await session(shared).callTool("update_user_profile", {
        action: "replace_all",
        text: "Lives in Lisbon.",
      }),
    ).toMatchObject({ isError: false });
    expect(await session(shared).sessionStart()).toBe("");
    expect(await stored("USER_PROFILE.md")).toBe("Lives in Lisbon.");
    expect(await session({ sessionId: "s2" }).sessionStart()).toContain(
      "Lives in Lisbon.",
    );
  });

  it("lets only one of two concurrent writers win and tells the other to retry", async () => {
    const { stored, session } = setup();
    await session().callTool("update_user_profile", {
      action: "replace_all",
      text: "Likes tea.",
    });
    const results = await Promise.all(
      ["Likes coffee.", "Likes cocoa."].map((text, at) =>
        session({ sessionId: `writer-${at}` }).callTool("update_user_profile", {
          action: "replace",
          old_text: "Likes tea.",
          text,
        }),
      ),
    );
    const conflicts = results.filter((result) => result.isError);
    expect(conflicts).toEqual([
      {
        text: "StorageConflictError: USER_PROFILE.md changed while you were editing it. Nothing was written. Retry the call.",
        isError: true,
      },
    ]);
    expect(["Likes coffee.", "Likes cocoa."]).toContain(
      await stored("USER_PROFILE.md"),
    );
  });

  it("lets only one of two concurrent writers create a missing file", async () => {
    const { stored, session } = setup();
    const results = await Promise.all(
      ["Likes coffee.", "Likes cocoa."].map((text, at) =>
        session({ sessionId: `writer-${at}` }).callTool("update_user_profile", {
          action: "replace_all",
          text,
        }),
      ),
    );
    expect(results.filter((result) => result.isError)).toEqual([
      {
        text: "StorageConflictError: USER_PROFILE.md changed while you were editing it. Nothing was written. Retry the call.",
        isError: true,
      },
    ]);
    const saved = results.find((result) => !result.isError);
    expect(saved?.text).toMatch(/^Saved USER_PROFILE\.md/);
    expect(["Likes coffee.", "Likes cocoa."]).toContain(
      await stored("USER_PROFILE.md"),
    );
  });

  it("types the tool input from its schema", () => {
    expectTypeOf(userProfile().tools).toEqualTypeOf<
      { update_user_profile: ToolSpec<FileEditInput> } | undefined
    >();
  });
});
