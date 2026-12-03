import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { z } from "zod";

import { inMemory } from "../storage/in-memory/create-in-memory-storage.ts";
import { type BoundTool, callTool } from "./call-tool.ts";
import { definePlugin, type HookContext } from "./define-plugin.ts";
import { MemoryFullError } from "./result/errors.ts";
import { err, ok } from "./result/result.ts";
import { createScopedFileStore } from "./scope/create-scoped-file-store.ts";
import { parseSessionIds } from "./scope/parse-session-ids.ts";
import { scopeRoot } from "./scope/scope-path.ts";

const notes = definePlugin({
  id: "notes",
  tools: {
    add_note: {
      description: "Add a note to NOTES.md.",
      input: z.object({
        text: z
          .string()
          .min(1)
          .describe("The note")
          .refine((text) => {
            if (text === "refine-throws") throw new Error("validator broke");
            return true;
          }),
      }),
      execute: async (input, ctx) => {
        expectTypeOf(input).toEqualTypeOf<{ text: string }>();
        if (input.text === "crash") throw new Error("disk on fire");
        if (input.text === "nothing") return undefined as never;
        if (input.text.length > 20)
          return err(new MemoryFullError("NOTES.md is full (20 chars)."));
        const written = await ctx.files.write("NOTES.md", input.text);
        if (!written.ok) return written;
        return ok(`Saved: ${input.text}`);
      },
    },
  },
});

const setup = () => {
  const ids = parseSessionIds({ sessionId: "s1", userId: "alice" });
  if (!ids.ok) throw ids.error;
  const root = scopeRoot("user", ids.value);
  if (!root.ok) throw root.error;
  const log = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const ctx: HookContext = {
    session: { id: ids.value.sessionId, visibility: "private" },
    files: createScopedFileStore(inMemory().files, root.value),
    state: { get: async () => ok(undefined), set: async () => ok(undefined) },
    now: () => new Date(),
    log,
  };
  const tools = new Map<string, BoundTool>(
    Object.entries(notes.tools ?? {}).map(([name, spec]) => [
      name,
      { spec, ctx },
    ]),
  );
  return {
    ctx,
    log,
    call: (name: string, input: unknown) => callTool(tools, name, input, log),
  };
};

describe("callTool", () => {
  it("runs the tool with validated input", async () => {
    const { ctx, call } = setup();
    expect(await call("add_note", { text: "tea" })).toEqual({
      text: "Saved: tea",
      isError: false,
    });
    expect(await ctx.files.read("NOTES.md")).toMatchObject({
      value: { text: "tea" },
    });
  });

  it("returns an error result the model can act on when input is invalid", async () => {
    const { ctx, call } = setup();
    const result = await call("add_note", { text: 3 });
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/^InvalidInputError: text: /);
    expect(await ctx.files.list()).toMatchObject({ value: [] });
  });

  it("renders a tool's error Result as its tag and message", async () => {
    expect(await setup().call("add_note", { text: "x".repeat(30) })).toEqual({
      text: "MemoryFullError: NOTES.md is full (20 chars).",
      isError: true,
    });
  });

  it("names the available tools when the model calls one that does not exist", async () => {
    expect(await setup().call("remember", {})).toEqual({
      text: 'NotFoundError: There is no tool named "remember". The tools are: add_note.',
      isError: true,
    });
  });

  it("turns a tool that throws into an error result and logs it", async () => {
    const { call, log } = setup();
    const result = await call("add_note", { text: "crash" });
    expect(result).toMatchObject({ isError: true });
    expect(result.text).toMatch(/^PluginError: The tool "add_note" failed/);
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining("add_note"),
      expect.objectContaining({ message: "disk on fire" }),
    );
  });

  it.each([
    ["throws in its input schema", "refine-throws", "validator broke"],
    ["returns something other than a Result", "nothing", undefined],
  ])("turns a tool that %s into an error result", async (_, text, cause) => {
    const { call, log } = setup();
    const result = await call("add_note", { text });
    expect(result).toMatchObject({ isError: true });
    expect(result.text).toMatch(/^PluginError: The tool "add_note" failed/);
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining("add_note"),
      cause === undefined
        ? undefined
        : expect.objectContaining({ message: cause }),
    );
  });

  it("says there are no tools when the model calls one and none exist", async () => {
    const log = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };
    expect(await callTool(new Map(), "remember", {}, log)).toEqual({
      text: 'NotFoundError: There is no tool named "remember". There are no tools.',
      isError: true,
    });
  });
});
