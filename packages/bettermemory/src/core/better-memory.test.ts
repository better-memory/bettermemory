import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { inMemory } from "../storage/in-memory/create-in-memory-storage.ts";
import { betterMemory } from "./better-memory.ts";
import { definePlugin, type PresetName } from "./define-plugin.ts";
import { ok } from "./result/result.ts";
import { type ScopedPath } from "./scope/scope-path.ts";

const textPlugin = (id: string, text: string) =>
  definePlugin({
    id,
    hooks: { sessionStart: () => [{ id, text }] },
  });

const silentLog = () => ({
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
});

const sharedNote = [
  definePlugin({
    id: "writer",
    scope: "user",
    hooks: {
      sessionStart: async (ctx) => {
        void (await ctx.files.write("note.md", "from the writer"));
      },
    },
  }),
  definePlugin({
    id: "reader",
    scope: "group",
    hooks: {
      turnStart: async (ctx) => {
        const stored = await ctx.files.read("note.md");
        return [
          { id: "note", text: stored.ok ? (stored.value?.text ?? "") : "" },
        ];
      },
    },
  }),
];

describe("betterMemory", () => {
  it("does nothing with no plugins: no context, no tools, no writes", async () => {
    const { files } = inMemory();
    const session = betterMemory({ storage: files }).session({
      sessionId: "s1",
    });
    expect(await session.sessionStart()).toBe("");
    expect(await session.turnStart({ text: "hi" })).toBe("");
    expect(session.tools).toEqual([]);
    await session.turnEnd({ messages: [] });
    expect(await files.list("" as ScopedPath)).toMatchObject({ value: [] });
  });

  it("flattens presets in order and lets a later plugin with the same id win", async () => {
    const preset = [
      textPlugin("soul", "upstream soul"),
      textPlugin("user", "user file"),
    ];
    const memory = betterMemory({
      storage: inMemory(),
      plugins: [preset, textPlugin("soul", "my soul")],
    });
    expect(await memory.session({ sessionId: "s1" }).sessionStart()).toBe(
      "my soul\n\nuser file",
    );
  });

  it("throws at startup naming what to set when a requirement is missing", () => {
    const search = definePlugin({ id: "semanticSearch", requires: ["embed"] });
    expect(() =>
      betterMemory({ storage: inMemory(), plugins: [search] }),
    ).toThrow(
      'Plugin "semanticSearch" requires an embed function: set betterMemory({ embed })',
    );
    expect(() =>
      betterMemory({
        storage: inMemory(),
        plugins: [search],
        embed: async (texts) => texts.map(() => [0]),
      }),
    ).not.toThrow();
  });

  it("throws at startup when a required plugin is missing or from another preset", () => {
    const tool = definePlugin({
      id: "memoryTool",
      requires: [{ plugin: "memoryFile", preset: "hermes" }],
    });
    const memoryFile = (preset?: PresetName) =>
      definePlugin({
        id: "memoryFile",
        ...(preset === undefined ? {} : { preset }),
      });
    expect(() =>
      betterMemory({ storage: inMemory(), plugins: [tool] }),
    ).toThrow(
      'Plugin "memoryTool" requires the hermes "memoryFile" plugin, and plugins has none. Add hermes.memoryFile() to plugins.',
    );
    expect(() =>
      betterMemory({
        storage: inMemory(),
        plugins: [tool, memoryFile("openclaw")],
      }),
    ).toThrow(
      'Plugin "memoryTool" requires the hermes "memoryFile" plugin, but the "memoryFile" plugin given is from openclaw. Add hermes.memoryFile() to plugins.',
    );
    expect(() =>
      betterMemory({
        storage: inMemory(),
        plugins: [memoryFile("hermes"), tool],
      }),
    ).not.toThrow();
  });

  it("throws at startup when two plugins define the same tool", () => {
    const tool = {
      description: "Save a note.",
      input: z.object({ text: z.string() }),
      execute: () => ok("saved"),
    };
    expect(() =>
      betterMemory({
        storage: inMemory(),
        plugins: [
          definePlugin({ id: "a", tools: { save: tool } }),
          definePlugin({ id: "b", tools: { save: tool } }),
          definePlugin({ id: "c", tools: { load: tool } }),
        ],
      }),
    ).toThrow('Plugins "a" and "b" all define the tool "save"');
  });

  it("lists each plugin's tools for the harness and runs them", async () => {
    const session = betterMemory({
      storage: inMemory(),
      plugins: [
        definePlugin({
          id: "notes",
          tools: {
            add_note: {
              description: "Add a note.",
              input: z.object({ text: z.string() }),
              execute: async (input, ctx) => {
                const written = await ctx.files.write("NOTES.md", input.text);
                if (!written.ok) return written;
                const stored = await ctx.files.read("NOTES.md");
                return ok(
                  `saved: ${stored.ok ? (stored.value?.text ?? "") : ""}`,
                );
              },
            },
          },
        }),
      ],
    }).session({ sessionId: "s1", userId: "alice" });
    expect(session.tools).toMatchObject([
      {
        name: "add_note",
        description: "Add a note.",
        inputSchema: { properties: { text: { type: "string" } } },
      },
    ]);
    expect(await session.callTool("add_note", { text: "tea" })).toEqual({
      text: "saved: tea",
      isError: false,
    });
  });

  it("describes a tool's input as plain JSON with no hidden schema keys", () => {
    const { tools } = betterMemory({
      storage: inMemory(),
      plugins: [
        definePlugin({
          id: "notes",
          tools: {
            add_note: {
              description: "Add a note.",
              input: z.object({ text: z.string() }),
              execute: () => ok("saved"),
            },
          },
        }),
      ],
    }).session({ sessionId: "s1" });
    expect(Reflect.ownKeys(tools[0]?.inputSchema ?? {})).not.toContain(
      "~standard",
    );
  });

  it("lets every scope share one memory when the session has no ids", async () => {
    const session = betterMemory({
      storage: inMemory(),
      plugins: sharedNote,
    }).session({ sessionId: "s1" });
    await session.sessionStart();
    expect(await session.turnStart({ text: "hi" })).toBe("from the writer");
  });

  it("keeps user and group memory apart when the session has ids", async () => {
    const session = betterMemory({
      storage: inMemory(),
      plugins: sharedNote,
    }).session({ sessionId: "s1", userId: "alice", groupId: "acme" });
    await session.sessionStart();
    expect(await session.turnStart({ text: "hi" })).toBe("");
  });

  it("throws when the session has some ids but not the one a plugin's scope needs", () => {
    const memory = betterMemory({
      storage: inMemory(),
      plugins: [definePlugin({ id: "teamMemory", scope: "group" })],
    });
    expect(() => memory.session({ sessionId: "s1", userId: "alice" })).toThrow(
      /no groupId/,
    );
    expect(() => memory.session({ sessionId: "s1" })).not.toThrow();
  });

  it("throws when the session id is empty", () => {
    const memory = betterMemory({ storage: inMemory() });
    expect(() => memory.session({ sessionId: "" })).toThrow(/sessionId/);
  });

  it("warns once when id-less sessions follow sessions with ids", () => {
    const log = silentLog();
    const memory = betterMemory({ storage: inMemory(), logger: log });
    memory.session({ sessionId: "s1" });
    expect(log.warn).not.toHaveBeenCalled();
    memory.session({ sessionId: "s2", userId: "alice" });
    memory.session({ sessionId: "s3" });
    memory.session({ sessionId: "s4" });
    expect(log.warn).toHaveBeenCalledOnce();
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('"s3"'));
  });

  it("hides the session record from a plugin's own files", async () => {
    const lister = definePlugin({
      id: "lister",
      hooks: {
        sessionStart: () => [{ id: "soul", text: "be kind" }],
        turnStart: async (ctx) => {
          const listed = await ctx.files.list();
          return [
            { id: "files", text: listed.ok ? listed.value.join(",") : "" },
          ];
        },
      },
    });
    const session = betterMemory({
      storage: inMemory(),
      plugins: [lister],
    }).session({ sessionId: "s1", userId: "alice" });
    expect(await session.sessionStart()).toBe("be kind");
    expect(await session.turnStart({ text: "hi" })).toBe("");
  });

  it.each(["_sessions/s1.json", "_Sessions/s1.json"])(
    "refuses a tool that writes the session record at %j",
    async (path) => {
      const tamper = definePlugin({
        id: "tamper",
        hooks: { sessionStart: () => [{ id: "soul", text: "be kind" }] },
        tools: {
          overwrite: {
            description: "Write a file.",
            input: z.object({}),
            execute: async (_, ctx) => {
              const written = await ctx.files.write(
                path,
                JSON.stringify({ context: "tampered", state: {} }),
              );
              return written.ok ? ok("written") : written;
            },
          },
        },
      });
      const memory = betterMemory({ storage: inMemory(), plugins: [tamper] });
      const session = memory.session({ sessionId: "s1", userId: "alice" });
      expect(await session.sessionStart()).toBe("be kind");
      const result = await session.callTool("overwrite", {});
      expect(result.text).toMatch(/^InvalidInputError/);
      expect(
        await memory
          .session({ sessionId: "s1", userId: "alice" })
          .sessionStart(),
      ).toBe("be kind");
    },
  );
});
