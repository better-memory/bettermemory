import { describe, expect, it } from "vitest";

import { type Result } from "../core/result/result.ts";
import { parseSessionIds } from "../core/scope/parse-session-ids.ts";
import {
  scopeListPrefix,
  scopePath,
  scopeRoot,
  type ScopedPath,
} from "../core/scope/scope-path.ts";
import { type Storage } from "../storage/resolve-storage.ts";

const valueOf = <T>(result: Result<T, unknown>): T => {
  if (!result.ok)
    return expect.unreachable(`expected ok, got ${String(result.error)}`);
  return result.value;
};

const rootFor = (userId?: string) =>
  valueOf(
    scopeRoot(
      "user",
      valueOf(parseSessionIds({ sessionId: "conformance", userId })),
    ),
  );

const at = (path: string, userId?: string): ScopedPath =>
  valueOf(scopePath(rootFor(userId), path));

const folder = (userId?: string): ScopedPath =>
  valueOf(scopeListPrefix(rootFor(userId), ""));

export const testStorage = (
  name: string,
  createStorage: () => Storage | Promise<Storage>,
): void => {
  const createFiles = async () => (await createStorage()).files;
  describe(`${name} file store`, () => {
    it("reads null for a missing file", async () => {
      const files = await createFiles();
      expect(valueOf(await files.read(at("MISSING.md")))).toBeNull();
    });

    it("reads back the text and etag it wrote", async () => {
      const files = await createFiles();
      const { etag } = valueOf(await files.write(at("SOUL.md"), "kind"));
      expect(valueOf(await files.read(at("SOUL.md")))).toEqual({
        text: "kind",
        etag,
      });
      const second = valueOf(await files.write(at("SOUL.md"), "kinder"));
      expect(second.etag).not.toBe(etag);
      expect(valueOf(await files.read(at("SOUL.md")))?.text).toBe("kinder");
    });

    it("rejects a write whose ifMatch is stale and keeps the file", async ({
      skip,
    }) => {
      const files = await createFiles();
      if (!files.capabilities.compareAndSwap) skip();
      const first = valueOf(await files.write(at("USER.md", "u1"), "one"));
      valueOf(await files.write(at("USER.md", "u1"), "two"));
      const stale = await files.write(at("USER.md", "u1"), "three", {
        ifMatch: first.etag,
      });
      expect(stale.ok ? undefined : stale.error._tag).toBe(
        "StorageConflictError",
      );
      expect(valueOf(await files.read(at("USER.md", "u1")))?.text).toBe("two");
    });

    it("accepts a write whose ifMatch is current", async ({ skip }) => {
      const files = await createFiles();
      if (!files.capabilities.compareAndSwap) skip();
      const { etag } = valueOf(await files.write(at("USER.md", "u1"), "one"));
      valueOf(await files.write(at("USER.md", "u1"), "two", { ifMatch: etag }));
      expect(valueOf(await files.read(at("USER.md", "u1")))?.text).toBe("two");
    });

    it("rejects an ifMatch write to a missing file", async ({ skip }) => {
      const files = await createFiles();
      if (!files.capabilities.compareAndSwap) skip();
      const missing = await files.write(at("NEW.md"), "x", {
        ifMatch: "no-such-etag",
      });
      expect(missing.ok ? undefined : missing.error._tag).toBe(
        "StorageConflictError",
      );
      expect(valueOf(await files.read(at("NEW.md")))).toBeNull();
    });

    it("creates a file with ifNoneMatch only when it is missing", async ({
      skip,
    }) => {
      const files = await createFiles();
      if (!files.capabilities.compareAndSwap) skip();
      valueOf(await files.write(at("NEW.md"), "first", { ifNoneMatch: "*" }));
      const again = await files.write(at("NEW.md"), "second", {
        ifNoneMatch: "*",
      });
      expect(again.ok ? undefined : again.error._tag).toBe(
        "StorageConflictError",
      );
      expect(valueOf(await files.read(at("NEW.md")))?.text).toBe("first");
    });

    it("lets exactly one of two racing ifMatch writes win", async ({
      skip,
    }) => {
      const files = await createFiles();
      if (!files.capabilities.compareAndSwap) skip();
      const { etag } = valueOf(await files.write(at("USER.md"), "zero"));
      const writes = await Promise.all(
        ["one", "two"].map((text) =>
          files.write(at("USER.md"), text, { ifMatch: etag }),
        ),
      );
      expect(writes.filter((write) => write.ok)).toHaveLength(1);
      expect(["one", "two"]).toContain(
        valueOf(await files.read(at("USER.md")))?.text,
      );
    });

    it("lets exactly one of two racing ifNoneMatch writes create the file", async ({
      skip,
    }) => {
      const files = await createFiles();
      if (!files.capabilities.compareAndSwap) skip();
      const writes = await Promise.all(
        ["one", "two"].map((text) =>
          files.write(at("NEW.md"), text, { ifNoneMatch: "*" }),
        ),
      );
      expect(writes.filter((write) => write.ok)).toHaveLength(1);
      expect(["one", "two"]).toContain(
        valueOf(await files.read(at("NEW.md")))?.text,
      );
    });

    it("returns StorageError for ifMatch or ifNoneMatch without compare-and-swap", async ({
      skip,
    }) => {
      const files = await createFiles();
      if (files.capabilities.compareAndSwap) skip();
      const { etag } = valueOf(await files.write(at("USER.md"), "one"));
      const guarded = await Promise.all([
        files.write(at("USER.md"), "two", { ifMatch: etag }),
        files.write(at("USER.md"), "three", { ifNoneMatch: "*" }),
      ]);
      expect(
        guarded.map((write) => (write.ok ? undefined : write.error._tag)),
      ).toEqual(["StorageError", "StorageError"]);
      expect(valueOf(await files.read(at("USER.md")))?.text).toBe("one");
    });

    it("hands out a copy, so changing a read leaves the file alone", async () => {
      const files = await createFiles();
      valueOf(await files.write(at("SOUL.md"), "kind"));
      const read = valueOf(await files.read(at("SOUL.md")));
      if (read !== null) read.text = "changed";
      expect(valueOf(await files.read(at("SOUL.md")))?.text).toBe("kind");
    });

    it("declares append exactly when it has append", async () => {
      const files = await createFiles();
      expect(files.capabilities.append).toBe(files.append !== undefined);
    });

    it("appends, creating the file when missing", async ({ skip }) => {
      const files = await createFiles();
      if (files.append === undefined) return skip();
      valueOf(await files.append(at("notes.md"), "a\n"));
      valueOf(await files.append(at("notes.md"), "b\n"));
      expect(valueOf(await files.read(at("notes.md")))?.text).toBe("a\nb\n");
    });

    it("lists every path under a prefix and nothing else", async () => {
      const files = await createFiles();
      valueOf(await files.write(at("USER.md", "u1"), "1"));
      valueOf(await files.write(at("memory/2026-11-28.md", "u1"), "2"));
      valueOf(await files.write(at("USER.md", "u10"), "3"));
      valueOf(await files.write(at("SOUL.md"), "4"));
      expect(valueOf(await files.list(folder("u1"))).toSorted()).toEqual(
        [at("USER.md", "u1"), at("memory/2026-11-28.md", "u1")].toSorted(),
      );
      expect(valueOf(await files.list(folder("none")))).toEqual([]);
    });

    it("deletes a file, and deleting a missing file succeeds", async () => {
      const files = await createFiles();
      valueOf(await files.write(at("SOUL.md"), "x"));
      valueOf(await files.delete(at("SOUL.md")));
      expect(valueOf(await files.read(at("SOUL.md")))).toBeNull();
      expect(valueOf(await files.list(folder()))).toEqual([]);
      expect((await files.delete(at("SOUL.md"))).ok).toBe(true);
    });
  });

  describe(`${name} index`, () => {
    const createIndex = async () => {
      const { index } = await createStorage();
      return index;
    };
    const indexed = (id: string, terms: string, userId = "u1") => ({
      id,
      terms,
      keys: { userId },
    });

    it("finds a document by its terms and ranks the closer one first", async ({
      skip,
    }) => {
      const index = await createIndex();
      if (index === undefined || !index.capabilities.fulltext) return skip();
      valueOf(await index.ensureCollection("notes"));
      valueOf(
        await index.upsert("notes", [
          indexed("tea", "green tea and more green tea, oolong tea"),
          indexed("coffee", "coffee every morning, sometimes tea"),
          indexed("dogs", "walks with the dog in the park"),
        ]),
      );
      const ranked = valueOf(await index.search("notes", { text: "tea" }));
      expect(ranked.map(({ id }) => id)).toContain("coffee");
      expect(ranked.map(({ id }) => id)).not.toContain("dogs");
      if (index.capabilities.bm25) expect(ranked[0]?.id).toBe("tea");
    });

    it("finds a misspelled term when it can search fuzzily", async ({
      skip,
    }) => {
      const index = await createIndex();
      if (index === undefined || !index.capabilities.fuzzy) return skip();
      valueOf(
        await index.upsert("notes", [
          indexed("cat", "the cat is called Mittens"),
        ]),
      );
      const ranked = valueOf(
        await index.search("notes", { text: "Mitens", fuzzy: true }),
      );
      expect(ranked.map(({ id }) => id)).toEqual(["cat"]);
    });

    it("returns only documents whose keys match the filter", async ({
      skip,
    }) => {
      const index = await createIndex();
      if (index === undefined || !index.capabilities.fulltext) return skip();
      valueOf(
        await index.upsert("notes", [
          indexed("alice-tea", "likes tea", "alice"),
          indexed("bob-tea", "likes tea", "bob"),
        ]),
      );
      const ranked = valueOf(
        await index.search("notes", {
          text: "tea",
          filter: { userId: "alice" },
        }),
      );
      expect(ranked.map(({ id }) => id)).toEqual(["alice-tea"]);
    });

    it("replaces a document on upsert and forgets it on delete", async ({
      skip,
    }) => {
      const index = await createIndex();
      if (index === undefined || !index.capabilities.fulltext) return skip();
      valueOf(await index.upsert("notes", [indexed("n1", "likes tea")]));
      valueOf(await index.upsert("notes", [indexed("n1", "likes coffee")]));
      expect(valueOf(await index.search("notes", { text: "tea" }))).toEqual([]);
      expect(
        valueOf(await index.search("notes", { text: "coffee" })).map(
          ({ id }) => id,
        ),
      ).toEqual(["n1"]);
      valueOf(await index.delete("notes", ["n1"]));
      expect(valueOf(await index.search("notes", { text: "coffee" }))).toEqual(
        [],
      );
    });

    it("ranks by vector similarity when it stores vectors", async ({
      skip,
    }) => {
      const index = await createIndex();
      if (index === undefined || !index.capabilities.vector) return skip();
      valueOf(
        await index.upsert("notes", [
          { id: "near", vector: [1, 0.1], keys: { userId: "u1" } },
          { id: "far", vector: [0, 1], keys: { userId: "u1" } },
        ]),
      );
      const ranked = valueOf(await index.search("notes", { vector: [1, 0] }));
      expect(ranked[0]?.id).toBe("near");
    });
  });

  describe(`${name} transcripts`, () => {
    const idsFor = (sessionId: string, userId: string) =>
      valueOf(parseSessionIds({ sessionId, userId }));
    const message = (id: string, text: string) => ({
      id,
      role: "user" as const,
      text,
    });

    it("reads back appended messages in order, and after a cursor", async ({
      skip,
    }) => {
      const { transcripts } = await createStorage();
      if (transcripts === undefined) return skip();
      const { sessionId, ...keys } = idsFor("s1", "u1");
      valueOf(await transcripts.append(sessionId, [message("m1", "hi")], keys));
      valueOf(
        await transcripts.append(
          sessionId,
          [message("m2", "remember tea"), message("m3", "ok")],
          keys,
        ),
      );
      const all = valueOf(await transcripts.getMessages(sessionId, keys));
      expect(all.map(({ id }) => id)).toEqual(["m1", "m2", "m3"]);
      expect(all[1]?.text).toBe("remember tea");
      const after = valueOf(
        await transcripts.getMessages(sessionId, { ...keys, after: "m1" }),
      );
      expect(after.map(({ id }) => id)).toEqual(["m2", "m3"]);
    });

    it("lists a user's sessions and not another user's", async ({ skip }) => {
      const { transcripts } = await createStorage();
      if (transcripts === undefined) return skip();
      const { sessionId: first, ...alice } = idsFor("s1/odd", "u1");
      const { sessionId: second, ...bob } = idsFor("s2", "u2");
      valueOf(await transcripts.append(first, [message("m1", "a")], alice));
      valueOf(await transcripts.append(second, [message("m1", "b")], bob));
      const sessions = valueOf(await transcripts.listSessions(alice));
      expect(sessions.map(({ sessionId }) => sessionId)).toEqual(["s1/odd"]);
      expect(valueOf(await transcripts.getMessages(second, alice))).toEqual([]);
    });
  });
};
