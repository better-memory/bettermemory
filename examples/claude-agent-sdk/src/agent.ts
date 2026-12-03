import { argv, stdout } from "node:process";
import { fileURLToPath } from "node:url";

import { query } from "@anthropic-ai/claude-agent-sdk";
import { type BetterMemory, betterMemory, fs } from "@bettermemory/core";
import { withMemory } from "@bettermemory/core/claude-agent-sdk";
import { openclaw } from "@bettermemory/core/openclaw";

export const ask = async (
  memory: BetterMemory,
  {
    sessionId,
    userId,
    prompt,
  }: { sessionId: string; userId: string; prompt: string },
): Promise<string> => {
  const messages = query({
    prompt,
    options: await withMemory(memory, {
      sessionId,
      userId,
      append: "You are a friendly assistant.",
    }),
  });
  for await (const message of messages)
    if (message.type === "result")
      return message.subtype === "success"
        ? message.result
        : `failed: ${message.errors.join("; ")}`;
  return "";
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
