import { describe, expect, it, vi } from "vitest";

import { type FileStore } from "../storage/file-store.ts";
import { inMemory } from "../storage/in-memory/create-in-memory-storage.ts";
import { betterMemory } from "./better-memory.ts";
import { definePlugin } from "./define-plugin.ts";
import { StorageConflictError } from "./result/errors.ts";
import { err } from "./result/result.ts";
import { parseSessionIds } from "./scope/parse-session-ids.ts";
import { sessionRecordPath } from "./scope/scope-path.ts";

const userFile = definePlugin({
  id: "userFile",
  hooks: {
    sessionStart: async (ctx) => {
      const stored = await ctx.files.read("USER.md");
      const text = stored.ok ? (stored.value?.text ?? "") : "";
      return [{ id: "user", text: `USER.md: ${text}` }];
    },
  },
});

const stateful = definePlugin({
  id: "stateful",
  hooks: {
    sessionStart: async (ctx) => {
      const saved = await ctx.state.set("seen", true);
      return [{ id: "saved", text: saved.ok ? "saved" : saved.error._tag }];
    },
  },
});

const silentLog = () => ({
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
});

const writeUserFile = async (
  files: FileStore,
  userId: string,
  text: string,
) => {
  const session = betterMemory({
    storage: files,
    plugins: [
      definePlugin({
        id: "seed",
        hooks: {
          sessionStart: async (ctx) => {
            void (await ctx.files.write("USER.md", text));
          },
        },
      }),
    ],
  }).session({ sessionId: crypto.randomUUID(), userId });
  await session.sessionStart();
};

describe("sessionStart", () => {
  it("returns the same context on every call for a session, even after files change", async () => {
    const { files } = inMemory();
    await writeUserFile(files, "alice", "likes tea");
    const memory = betterMemory({ storage: files, plugins: [userFile] });
    const ids = { sessionId: "s1", userId: "alice" };

    expect(await memory.session(ids).sessionStart()).toBe("USER.md: likes tea");
    await writeUserFile(files, "alice", "likes coffee");
    expect(await memory.session(ids).sessionStart()).toBe("USER.md: likes tea");
    expect(
      await memory.session({ ...ids, sessionId: "s2" }).sessionStart(),
    ).toBe("USER.md: likes coffee");
  });

  it("keeps the same session id apart for two users", async () => {
    const { files } = inMemory();
    await writeUserFile(files, "alice", "likes tea");
    await writeUserFile(files, "bob", "likes coffee");
    const memory = betterMemory({ storage: files, plugins: [userFile] });
    expect(
      await memory.session({ sessionId: "s1", userId: "alice" }).sessionStart(),
    ).toBe("USER.md: likes tea");
    expect(
      await memory.session({ sessionId: "s1", userId: "bob" }).sessionStart(),
    ).toBe("USER.md: likes coffee");
  });

  it("gives concurrent first calls for a session the same context", async () => {
    const calls: number[] = [];
    const counter = definePlugin({
      id: "counter",
      hooks: {
        sessionStart: () => {
          calls.push(calls.length + 1);
          return [{ id: "call", text: `call ${calls.length}` }];
        },
      },
    });
    const memory = betterMemory({ storage: inMemory(), plugins: [counter] });
    const contexts = await Promise.all(
      [1, 2, 3].map(() => memory.session({ sessionId: "s1" }).sessionStart()),
    );
    expect(new Set(contexts).size).toBe(1);
    expect(await memory.session({ sessionId: "s1" }).sessionStart()).toBe(
      contexts[0],
    );
  });

  it("fits the context into the budget and logs which blocks it cut or dropped", async () => {
    const long = definePlugin({
      id: "long",
      hooks: {
        sessionStart: () => [
          { id: "MEMORY.md", text: "x".repeat(5_000), priority: 2 },
          { id: "daily", text: "y".repeat(5_000), priority: 1 },
        ],
      },
    });
    const log = silentLog();
    const context = await betterMemory({
      storage: inMemory(),
      plugins: [long],
      budget: 1_000,
      logger: log,
    })
      .session({ sessionId: "s1" })
      .sessionStart();
    expect(context.length).toBeLessThanOrEqual(1_000);
    expect(context).toMatch(/characters cut/);
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringMatching(
        /Cut to head and tail: MEMORY\.md\. Dropped: daily\./,
      ),
    );
  });

  it("logs a corrupt session record and never overwrites it", async () => {
    const { files } = inMemory();
    const ids = parseSessionIds({ sessionId: "s1", userId: "alice" });
    if (!ids.ok) throw ids.error;
    const path = sessionRecordPath(ids.value);
    if (!path.ok) throw path.error;
    expect(await files.write(path.value, "{not json")).toMatchObject({
      ok: true,
    });
    const log = silentLog();
    const context = await betterMemory({
      storage: files,
      plugins: [stateful],
      logger: log,
    })
      .session({ sessionId: "s1", userId: "alice" })
      .sessionStart();
    expect(context).toBe("StorageError");
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining("corrupt"),
      expect.objectContaining({ _tag: "StorageError" }),
    );
    expect(await files.read(path.value)).toMatchObject({
      value: { text: "{not json" },
    });
  });

  it("still returns the context when every save conflicts", async () => {
    const { files } = inMemory();
    const log = silentLog();
    const conflicting: FileStore = {
      ...files,
      write: async () => err(new StorageConflictError("someone else wrote")),
    };
    const memory = betterMemory({
      storage: conflicting,
      plugins: [stateful],
      logger: log,
    });
    expect(await memory.session({ sessionId: "s1" }).sessionStart()).toBe(
      "StorageConflictError",
    );
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining("someone else wrote"),
      expect.objectContaining({ _tag: "StorageConflictError" }),
    );
  });
});
