import { argv, stdout } from "node:process";
import { fileURLToPath } from "node:url";

import { createOpenAI } from "@ai-sdk/openai";
import { ToolLoopAgent } from "ai";
import { type BetterMemory, betterMemory, fs } from "@bettermemory/core";
import { withMemory } from "@bettermemory/core/ai-sdk";
import { openclaw } from "@bettermemory/core/openclaw";

export const ask = async (
  memory: BetterMemory,
  {
    sessionId,
    userId,
    prompt,
  }: { sessionId: string; userId: string; prompt: string },
): Promise<string> => {
  const openai = createOpenAI();
  const agent = new ToolLoopAgent({
    model: openai("gpt-5.5"),
    ...(await withMemory(memory, {
      sessionId,
      userId,
      instructions: "You are a friendly assistant.",
    })),
  });
  const { text } = await agent.generate({ prompt });
  return text;
};

if (argv[1] === fileURLToPath(import.meta.url)) {
  const memory = betterMemory({
    storage: fs("./.bettermemory"),
    transcripts: { source: "bettermemory" },
    plugins: [openclaw()],
  });
  for (const [sessionId, prompt] of [
    ["monday", "Remember that I like green tea."],
    ["tuesday", "What do I like to drink?"],
    ["wednesday", "When did I tell you what I like to drink?"],
  ] as const)
    stdout.write(
      `${sessionId}: ${await ask(memory, { sessionId, userId: "alice", prompt })}\n`,
    );
}
