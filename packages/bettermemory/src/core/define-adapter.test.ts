import { expect, it } from "vitest";

import { inMemory } from "../storage/in-memory/create-in-memory-storage.ts";
import { betterMemory } from "./better-memory.ts";
import { defineAdapter } from "./define-adapter.ts";
import { definePlugin } from "./define-plugin.ts";

it("hands the adapter a session for the caller's ids and harness", async () => {
  const withMemory = defineAdapter({
    harness: "test",
    attach: async (session, options: { prefix: string }) => ({
      instructions: options.prefix + (await session.sessionStart()),
      toolNames: session.tools.map((tool) => tool.name),
    }),
  });
  const memory = betterMemory({
    storage: inMemory(),
    plugins: [
      definePlugin({
        id: "soul",
        hooks: {
          sessionStart: (ctx) => [
            {
              id: "soul",
              text: `be kind to ${ctx.session.userId} on ${ctx.harness}`,
            },
          ],
        },
      }),
    ],
  });
  expect(
    await withMemory(memory, {
      sessionId: "s1",
      userId: "alice",
      prefix: "Memory: ",
    }),
  ).toEqual({
    instructions: "Memory: be kind to alice on test",
    toolNames: [],
  });
});
