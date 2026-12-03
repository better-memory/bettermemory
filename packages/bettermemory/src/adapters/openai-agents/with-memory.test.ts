import {
  Agent,
  type Model,
  run,
  setTracingDisabled,
  Usage,
} from "@openai/agents";
import { expect, it } from "vitest";

import { betterMemory } from "../../core/better-memory.ts";
import { type CompletedTurn, definePlugin } from "../../core/define-plugin.ts";
import { inMemory } from "../../storage/in-memory/create-in-memory-storage.ts";
import { withMemory } from "./with-memory.ts";

setTracingDisabled(true);

const replies = (texts: string[]): Model => {
  const queue = [...texts];
  return {
    getResponse: async () => ({
      usage: new Usage(),
      output: [
        {
          type: "message",
          role: "assistant",
          status: "completed",
          content: [{ type: "output_text", text: queue.shift() ?? "" }],
        },
      ],
    }),
    getStreamedResponse: async function* () {
      yield* [];
    },
  };
};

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
  const { rememberRun, ...agentMemory } = await withMemory(memory, {
    sessionId: "s1",
  });
  const agent = new Agent({
    name: "test",
    model: replies(["Hello Ada.", "Tea, as always."]),
    ...agentMemory,
  });
  const first = await run(agent, "My name is Ada.");
  await rememberRun(first);
  await rememberRun(
    await run(agent, [
      ...first.history,
      { role: "user", content: "What do I drink?" },
    ]),
  );
  expect(turns.at(-1)?.messages).toEqual([
    { role: "user", text: "What do I drink?" },
    { role: "assistant", text: "Tea, as always." },
  ]);
});
