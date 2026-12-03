import { argv, stdout } from "node:process";
import { fileURLToPath } from "node:url";

import { Agent, run } from "@openai/agents";
import { type BetterMemory, betterMemory, fs } from "@bettermemory/core";
import { withMemory } from "@bettermemory/core/openai-agents";
import { openclaw } from "@bettermemory/core/openclaw";

export const ask = async (
  memory: BetterMemory,
  {
    sessionId,
    userId,
    prompt,
  }: { sessionId: string; userId: string; prompt: string },
): Promise<string> => {
  const { rememberRun, ...agentMemory } = await withMemory(memory, {
    sessionId,
    userId,
    instructions: "You are a friendly assistant.",
  });
  const agent = new Agent({
    name: "Assistant",
    model: "gpt-5.5",
    ...agentMemory,
  });
  const result = await run(agent, prompt);
  await rememberRun(result);
  return result.finalOutput ?? "";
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
