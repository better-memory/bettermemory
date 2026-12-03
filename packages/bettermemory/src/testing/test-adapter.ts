import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { type BetterMemory, betterMemory } from "../core/better-memory.ts";
import { definePlugin } from "../core/define-plugin.ts";
import { MemoryFullError } from "../core/result/errors.ts";
import { err, ok, type Result } from "../core/result/result.ts";
import { parseSessionIds } from "../core/scope/parse-session-ids.ts";
import { scopePath, scopeRoot } from "../core/scope/scope-path.ts";
import { type FileStore } from "../storage/file-store.ts";
import { inMemory } from "../storage/in-memory/create-in-memory-storage.ts";
import {
  type MockModel,
  startMockModel,
} from "./mock-model/start-mock-model.ts";

export interface AdapterTurn {
  memory: BetterMemory;
  sessionId: string;
  userId: string;
  prompt: string;
  model: Pick<MockModel, "url" | "anthropicUrl" | "openaiUrl">;
}

const userId = "conformance-user";

const valueOf = <T>(result: Result<T, unknown>): T => {
  if (!result.ok)
    return expect.unreachable(`expected ok, got ${String(result.error)}`);
  return result.value;
};

const probe = definePlugin<{
  conformance_note: { text: string };
  conformance_count: { count: number };
  conformance_full: { text: string };
}>({
  id: "conformance",
  hooks: {
    sessionStart: (ctx) => [
      { id: "conformance", text: `conformance context for ${ctx.session.id}` },
    ],
    turnStart: (_ctx, turn) => [
      { id: "conformance-turn", text: `conformance turn for ${turn.text}` },
    ],
    turnEnd: async (ctx, turn) => {
      valueOf(await ctx.files.write("turn.json", JSON.stringify(turn)));
    },
  },
  tools: {
    conformance_note: {
      description: "Save a conformance note.",
      input: z.object({ text: z.string() }),
      execute: async ({ text }, ctx) => {
        const written = await ctx.files.write("note.md", text);
        if (!written.ok) return written;
        return ok(`saved note: ${text}`);
      },
    },
    conformance_count: {
      description: "Count something for conformance.",
      input: z.object({ count: z.number().int() }),
      execute: ({ count }) => ok(`counted ${count}`),
    },
    conformance_full: {
      description: "A conformance tool whose memory is always full.",
      input: z.object({ text: z.string() }),
      execute: () => err(new MemoryFullError("conformance memory is full")),
    },
  },
});

const failedToolText = "MemoryFullError: conformance memory is full";

const completedTurnSchema = z.object({
  messages: z.array(z.object({ role: z.string(), text: z.string() })),
});

const readFile = async (
  files: FileStore,
  sessionId: string,
  path: string,
): Promise<string | undefined> => {
  const root = valueOf(
    scopeRoot("user", valueOf(parseSessionIds({ sessionId, userId }))),
  );
  return valueOf(await files.read(valueOf(scopePath(root, path))))?.text;
};

export interface TestAdapterOptions {
  toolName?: (name: string) => string;
  turnStart?: boolean;
}

export const testAdapter = (
  name: string,
  runTurn: (turn: AdapterTurn) => Promise<unknown>,
  { toolName = (tool) => tool, turnStart = true }: TestAdapterOptions = {},
): void => {
  describe(`${name} adapter`, () => {
    const token = `tok-${randomBytes(6).toString("hex")}`;
    const sessionId = `session-${token}`;
    const prompt = `Remember that I like tea. ${token}`;
    const storage = inMemory();
    const state: { mock?: MockModel } = {};
    const mock = (): MockModel =>
      state.mock ?? expect.fail("the mock model did not start");
    const requests = () => mock().requests(token);
    const storedTurn = async () =>
      completedTurnSchema.parse(
        JSON.parse(
          (await readFile(storage.files, sessionId, "turn.json")) ?? "null",
        ),
      );

    beforeAll(async () => {
      state.mock = await startMockModel();
      mock().script(token, [
        {
          callTool: {
            name: toolName("conformance_note"),
            input: { text: "likes tea" },
          },
        },
        {
          callTool: {
            name: toolName("conformance_full"),
            input: { text: "likes tea" },
          },
        },
        { say: `all done ${token}` },
      ]);
      await runTurn({
        memory: betterMemory({ storage, plugins: [probe] }),
        sessionId,
        userId,
        prompt,
        model: mock(),
      });
    });
    afterAll(async () => {
      await state.mock?.stop();
    });

    it("sends the model only requests the mock model scripted", () => {
      expect(mock().unmatched()).toEqual([]);
    });

    it("puts the session-start context in the model's system prompt", () => {
      expect(requests().length).toBeGreaterThan(0);
      for (const request of requests())
        expect(request.system).toContain(
          `conformance context for ${sessionId}`,
        );
    });

    it.skipIf(!turnStart)(
      "shows the model the turn-start context for the prompt",
      () => {
        const first = requests()[0];
        expect(
          [first?.system, ...(first?.messages ?? []).map((m) => m.text)].join(
            "\n",
          ),
        ).toContain(`conformance turn for ${prompt}`);
      },
    );

    it("offers every memory tool with its JSON schema", () => {
      const memory = betterMemory({ storage: inMemory(), plugins: [probe] });
      const { tools } = memory.session({ sessionId: "schemas", userId });
      for (const descriptor of tools) {
        const offered = requests()[0]?.tools.find(
          (offer) => offer.name === toolName(descriptor.name),
        );
        expect(offered?.description).toBe(descriptor.description);
        expect(offered?.inputSchema).toMatchObject({
          type: "object",
          properties: descriptor.inputSchema["properties"],
          required: descriptor.inputSchema["required"],
        });
      }
    });

    it("runs a tool call through callTool and sends the result back", async () => {
      expect(await readFile(storage.files, sessionId, "note.md")).toBe(
        "likes tea",
      );
      expect(requests().at(-1)?.messages).toContainEqual(
        expect.objectContaining({
          role: "tool",
          text: "saved note: likes tea",
        }),
      );
    });

    it("sends a failed tool call's error back to the model", () => {
      const toolTexts = (requests().at(-1)?.messages ?? [])
        .filter((message) => message.role === "tool")
        .map((message) => message.text);
      expect(toolTexts.join("\n")).toContain(failedToolText);
    });

    it("ends the turn with the turn's messages, failed tool calls included", async () => {
      const { messages } = await storedTurn();
      expect(messages).toContainEqual({ role: "user", text: prompt });
      expect(messages).toContainEqual({
        role: "tool",
        text: "saved note: likes tea",
      });
      expect(messages).toContainEqual({ role: "tool", text: failedToolText });
      expect(messages).toContainEqual({
        role: "assistant",
        text: `all done ${token}`,
      });
    });
  });
};
