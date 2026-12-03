import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { parseSessionIds } from "../../core/scope/parse-session-ids.ts";
import {
  scopePath,
  scopeRoot,
  type ScopedPath,
} from "../../core/scope/scope-path.ts";
import { testStorage } from "../../testing/test-storage.ts";
import { fs } from "./create-fs-storage.ts";

const tempRoot = () => mkdtempSync(join(tmpdir(), "bettermemory-fs-"));

const userPath = (userId: string, path: string): ScopedPath => {
  const ids = parseSessionIds({ sessionId: "s1", userId });
  if (!ids.ok) throw ids.error;
  const root = scopeRoot("user", ids.value);
  if (!root.ok) throw root.error;
  const scoped = scopePath(root.value, path);
  if (!scoped.ok) throw scoped.error;
  return scoped.value;
};

testStorage("fs", () => fs(tempRoot()));

describe("fs", () => {
  it("keeps files and the index on disk for the next process", async () => {
    const root = tempRoot();
    const first = fs(root);
    expect(
      await first.files.write(userPath("alice", "USER.md"), "likes tea"),
    ).toMatchObject({ ok: true });
    expect(
      await first.index.upsert("notes", [
        { id: "n1", terms: "likes green tea", keys: { userId: "alice" } },
      ]),
    ).toMatchObject({ ok: true });
    expect(readFileSync(join(root, "users/alice/USER.md"), "utf8")).toBe(
      "likes tea",
    );
    const second = fs(root);
    expect(await second.index.search("notes", { text: "tea" })).toMatchObject({
      value: [{ id: "n1" }],
    });
  });

  it("refuses a path outside its folder", async () => {
    const { files } = fs(tempRoot());
    const escape = "../escape.md" as ScopedPath;
    expect(await files.write(escape, "x")).toMatchObject({
      ok: false,
      error: { _tag: "StorageError" },
    });
  });

  it("gives the same text the same etag", async () => {
    const { files } = fs(tempRoot());
    const soul = userPath("alice", "SOUL.md");
    const first = await files.write(soul, "kind");
    expect(await files.write(soul, "other")).toMatchObject({ ok: true });
    const again = await files.write(soul, "kind");
    expect(first.ok && again.ok && first.value.etag === again.value.etag).toBe(
      true,
    );
  });

  it("lists nothing outside its folder", async () => {
    const { files } = fs(tempRoot());
    expect(await files.list("../" as ScopedPath)).toMatchObject({
      ok: false,
      error: { _tag: "StorageError" },
    });
  });

  it("lets exactly one of two processes' racing ifMatch writes win, and keeps every append", async () => {
    const root = tempRoot();
    const [first, second] = [fs(root), fs(root)];
    const notes = userPath("alice", "NOTES.md");
    const created = await first.files.write(notes, "v0");
    if (!created.ok) throw created.error;
    const writes = await Promise.all(
      [first, second].map(({ files }, at) =>
        files.write(notes, `v${at + 1}`, { ifMatch: created.value.etag }),
      ),
    );
    expect(writes.filter(({ ok }) => ok)).toHaveLength(1);
    const log = userPath("alice", "log.txt");
    await Promise.all(
      Array.from(
        { length: 20 },
        (_, at) =>
          (at % 2 === 0 ? first : second).files.append?.(log, `${at}\n`) ??
          Promise.resolve(),
      ),
    );
    expect(
      readFileSync(join(root, "users/alice/log.txt"), "utf8")
        .split("\n")
        .filter(Boolean),
    ).toHaveLength(20);
  });

  it("says which index file is unreadable instead of starting an empty one", async () => {
    const root = tempRoot();
    const { index } = fs(root);
    expect(
      await index.upsert("notes", [{ id: "n1", terms: "tea", keys: {} }]),
    ).toMatchObject({ ok: true });
    writeFileSync(join(root, "_index/notes.json"), "{ not json");
    const searched = await fs(root).index.search("notes", { text: "tea" });
    expect(searched.ok ? "" : searched.error.message).toContain(
      "_index/notes.json",
    );
  });
});
