import { describe, expect, it } from "vitest";

import { parseSessionIds } from "./parse-session-ids.ts";
import {
  decodeId,
  scopeListPrefix,
  scopePath,
  scopeRoot,
  type ScopeRoot,
  sessionRecordPath,
  transcriptFolder,
  transcriptPath,
} from "./scope-path.ts";

const idsOf = (input: object) => {
  const parsed = parseSessionIds({ sessionId: "s1", ...input });
  if (!parsed.ok) throw parsed.error;
  return parsed.value;
};

const rootOf = (input: object): ScopeRoot => {
  const root = scopeRoot("user", idsOf(input));
  if (!root.ok) throw root.error;
  return root.value;
};

describe("scopeRoot", () => {
  it("prefixes each scope with its own id", () => {
    const ids = idsOf({ userId: "u1", groupId: "g1" });
    expect(scopeRoot("user", ids)).toMatchObject({ value: "users/u1/" });
    expect(scopeRoot("group", ids)).toMatchObject({ value: "groups/g1/" });
    expect(scopeRoot("global", ids)).toMatchObject({ value: "global/" });
  });

  it("collapses every scope to global when the session has no ids", () => {
    const ids = idsOf({});
    expect(scopeRoot("user", ids)).toMatchObject({ value: "global/" });
    expect(scopeRoot("group", ids)).toMatchObject({ value: "global/" });
  });

  it("fails when some ids are passed but not the one the scope needs", () => {
    const userOnly = scopeRoot("group", idsOf({ userId: "u1" }));
    expect(userOnly.ok ? undefined : userOnly.error._tag).toBe(
      "MissingScopeIdError",
    );
    const groupOnly = scopeRoot("user", idsOf({ groupId: "g1" }));
    expect(groupOnly.ok ? undefined : groupOnly.error.message).toContain(
      "userId",
    );
  });

  it("gives ids that differ only in case roots that differ on a case-insensitive disk", () => {
    expect(rootOf({ userId: "Alice" }).toLowerCase()).not.toBe(
      rootOf({ userId: "alice" }).toLowerCase(),
    );
  });

  it.each(["a/../b", "..", ".", "a\\b", "ü/ß"])(
    "keeps the odd id %j inside one folder",
    (userId) => {
      expect(rootOf({ userId }).split("/")).toEqual([
        "users",
        expect.stringMatching(/^[a-z0-9_~-]+$/),
        "",
      ]);
    },
  );
});

describe("scopePath", () => {
  it("puts a relative path under the root", () => {
    expect(scopePath(rootOf({ userId: "u1" }), "memory/a.md")).toMatchObject({
      value: "users/u1/memory/a.md",
    });
  });

  it.each([
    "../u2/USER.md",
    "/etc/passwd",
    "a/../../b",
    "a\\b",
    "",
    ".",
    "..",
    "a//b",
    "memory/",
    "NOTES\u0000.md",
    "a\nb",
    "_sessions/s1.json",
    "_Sessions/s1.json",
  ])("rejects %j as a file path", (path) => {
    const escaped = scopePath(rootOf({ userId: "u1" }), path);
    expect(escaped.ok ? undefined : escaped.error._tag).toBe(
      "InvalidInputError",
    );
  });
});

describe("scopeListPrefix", () => {
  it("allows the empty prefix and a folder prefix", () => {
    const root = rootOf({ userId: "u1" });
    expect(scopeListPrefix(root, "")).toMatchObject({ value: root });
    expect(scopeListPrefix(root, "memory/")).toMatchObject({
      value: `${root}memory/`,
    });
  });

  it.each(["../", "a//", "/", "_sessions/"])("rejects %j", (prefix) => {
    const listed = scopeListPrefix(rootOf({ userId: "u1" }), prefix);
    expect(listed.ok ? undefined : listed.error._tag).toBe("InvalidInputError");
  });
});

describe("sessionRecordPath", () => {
  it("keeps the same session id apart for two users", () => {
    expect(sessionRecordPath(idsOf({ userId: "u1" }))).not.toEqual(
      sessionRecordPath(idsOf({ userId: "u2" })),
    );
  });

  it("is a path no plugin can write", () => {
    const record = sessionRecordPath(idsOf({ userId: "u1" }));
    const root = rootOf({ userId: "u1" });
    const relative = record.ok ? record.value.slice(root.length) : "";
    expect(record.ok && record.value.startsWith(root)).toBe(true);
    expect(scopePath(root, relative).ok).toBe(false);
  });
});

describe("transcriptPath", () => {
  it.each(["a/../b", "ü/ß", "Mixed Case.jsonl"])(
    "keeps the odd session id %j in the owner's folder and decodes back",
    (sessionId) => {
      const ids = idsOf({ sessionId, userId: "u/1", groupId: "g1" });
      const folder = transcriptFolder(ids);
      const name = transcriptPath(ids).slice(folder.length);
      expect(folder).toBe("transcripts/users/u~2f1/");
      expect(name).toMatch(/^[a-z0-9_~-]+\.jsonl$/);
      expect(decodeId(name.slice(0, -".jsonl".length))).toBe(sessionId);
    },
  );

  it("files a session without a userId under its group, then global", () => {
    expect(transcriptFolder(idsOf({ groupId: "g1" }))).toBe(
      "transcripts/groups/g1/",
    );
    expect(transcriptFolder(idsOf({}))).toBe("transcripts/global/");
  });
});
