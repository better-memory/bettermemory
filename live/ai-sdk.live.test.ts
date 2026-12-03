import { createOpenAI } from "@ai-sdk/openai";
import { ToolLoopAgent } from "ai";
import { withMemory } from "@bettermemory/core/ai-sdk";
import { describe, expect, it } from "vitest";

import { seededMemory } from "./_utils/seeded-memory.ts";

describe.skipIf((process.env["OPENAI_API_KEY"] ?? "") === "")(
  "AI SDK with a real model",
  () => {
    it("answers from the memory injected at session start", async () => {
      const agent = new ToolLoopAgent({
        model: createOpenAI()(process.env["LIVE_OPENAI_MODEL"] ?? "gpt-5.5"),
        maxOutputTokens: 1024,
        ...(await withMemory(seededMemory(), {
          sessionId: "live-ai-sdk",
          userId: "alice",
          instructions: "You are a terse assistant.",
        })),
      });

      const { text } = await agent.generate({
        prompt: "What is my favourite drink? Answer in three words or fewer.",
      });

      expect(text).toMatch(/tea/i);
    });
  },
);
