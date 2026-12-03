import { generateText, isStepCount } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { expect, it } from "vitest";

import { betterMemory } from "../../core/better-memory.ts";
import { type CompletedTurn, definePlugin } from "../../core/define-plugin.ts";
import { inMemory } from "../../storage/in-memory/create-in-memory-storage.ts";
import { withMemory } from "./with-memory.ts";

const reply = (text: string) => ({
  content: [{ type: "text" as const, text }],
  finishReason: { unified: "stop" as const, raw: undefined },
  usage: {
    inputTokens: {
      total: 1,
      noCache: undefined,
      cacheRead: undefined,
      cacheWrite: undefined,
    },
    outputTokens: { total: 1, text: undefined, reasoning: undefined },
  },
  warnings: [],
});

it("records only the new turn's messages when the history is passed back", async () => {
  const turns: CompletedTurn[] = [];
  const memory = betterMemory({
    storage: inMemory(),
    plugins: [
      definePlugin({
        id: "recorder",
        hooks: {
          turnEnd: (_ctx, turn) => {
            turns.push(turn);
          },
        },
      }),
    ],
  });
  const model = new MockLanguageModelV4({
    doGenerate: [reply("Hello Ada."), reply("Tea, as always.")],
  });
  const settings = await withMemory(memory, { sessionId: "s1" });
  const first = await generateText({
    model,
    stopWhen: isStepCount(5),
    ...settings,
    prompt: "My name is Ada.",
  });
  await generateText({
    model,
    stopWhen: isStepCount(5),
    ...settings,
    messages: [
      { role: "user", content: "My name is Ada." },
      ...first.response.messages,
      { role: "user", content: "What do I drink?" },
    ],
  });
  expect(turns.at(-1)?.messages).toEqual([
    { role: "user", text: "What do I drink?" },
    { role: "assistant", text: "Tea, as always." },
  ]);
});
