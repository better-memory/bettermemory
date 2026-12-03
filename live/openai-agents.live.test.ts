import { Agent, run, setTracingDisabled } from "@openai/agents";
import { withMemory } from "@bettermemory/core/openai-agents";
import { describe, expect, it } from "vitest";

import { seededMemory } from "./_utils/seeded-memory.ts";

setTracingDisabled(true);

describe.skipIf((process.env["OPENAI_API_KEY"] ?? "") === "")(
  "OpenAI Agents SDK with a real model",
  () => {
    it("answers from the memory injected at session start", async () => {
      const { rememberRun, ...agentMemory } = await withMemory(seededMemory(), {
        sessionId: "live-openai-agents",
        userId: "alice",
        instructions: "You are a terse assistant.",
      });
      const agent = new Agent({
        name: "Assistant",
        model: process.env["LIVE_OPENAI_MODEL"] ?? "gpt-5.5",
        modelSettings: { maxTokens: 1024 },
        ...agentMemory,
      });

      const result = await run(
        agent,
        "What is my favourite drink? Answer in three words or fewer.",
        { maxTurns: 2 },
      );
      await rememberRun(result);

      expect(result.finalOutput).toMatch(/tea/i);
    });
  },
);
