import { describe, expect, it } from "vitest";

import { type FileStore } from "../../storage/file-store.ts";
import { inMemory } from "../../storage/in-memory/create-in-memory-storage.ts";
import { createScopedFileStore } from "./create-scoped-file-store.ts";
import { parseSessionIds } from "./parse-session-ids.ts";
import { scopeRoot, type ScopedPath } from "./scope-path.ts";

const scopedFor = (files: FileStore, input: object) => {
  const ids = parseSessionIds({ sessionId: "s1", ...input });
  if (!ids.ok) throw ids.error;
  const root = scopeRoot("user", ids.value);
  if (!root.ok) throw root.error;
  return createScopedFileStore(files, root.value);
};

const caseInsensitive = (files: FileStore): FileStore => {
  const fold = (path: ScopedPath) => path.toLowerCase() as ScopedPath;
  return {
    capabilities: files.capabilities,
    read: (path) => files.read(fold(path)),
    write: (path, text, options) => files.write(fold(path), text, options),
    delete: (path) => files.delete(fold(path)),
    list: (prefix) => files.list(fold(prefix)),
  };
};

describe("createScopedFileStore", () => {
  it("reads back what a plugin wrote at a relative path", async () => {
    const alice = scopedFor(inMemory().files, { userId: "alice" });
    expect(await alice.write("USER.md", "likes tea")).toMatchObject({
      ok: true,
    });
    expect(await alice.read("USER.md")).toMatchObject({
      value: { text: "likes tea" },
    });
  });

  it("keeps one user's files out of another user's reads and lists", async () => {
    const { files } = inMemory();
    const alice = scopedFor(files, { userId: "alice" });
    const bob = scopedFor(files, { userId: "bob" });
    expect(await alice.write("USER.md", "likes tea")).toMatchObject({
      ok: true,
    });
    expect(await alice.write("memory/2026-11-28.md", "met bob")).toMatchObject({
      ok: true,
    });
    expect(await bob.read("USER.md")).toMatchObject({ value: null });
    expect(await bob.list()).toMatchObject({ value: [] });
    expect(await alice.list()).toMatchObject({
      value: ["USER.md", "memory/2026-11-28.md"],
    });
    expect(await alice.list("memory/")).toMatchObject({
      value: ["memory/2026-11-28.md"],
    });
  });

  it("keeps Alice and alice apart on a case-insensitive store", async () => {
    const files = caseInsensitive(inMemory().files);
    const upper = scopedFor(files, { userId: "Alice" });
    const lower = scopedFor(files, { userId: "alice" });
    expect(await upper.write("USER.md", "upper")).toMatchObject({ ok: true });
    expect(await lower.read("USER.md")).toMatchObject({ value: null });
  });

  it.each(["../bob/USER.md", "", "a//b", "notes/"])(
    "rejects the path %j and writes nothing",
    async (path) => {
      const { files } = inMemory();
      const alice = scopedFor(files, { userId: "alice" });
      const written = await alice.write(path, "x");
      expect(written.ok ? undefined : written.error._tag).toBe(
        "InvalidInputError",
      );
      expect(await scopedFor(files, {}).list()).toMatchObject({ value: [] });
      expect(await alice.list()).toMatchObject({ value: [] });
    },
  );
});
