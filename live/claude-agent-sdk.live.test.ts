import { query } from "@anthropic-ai/claude-agent-sdk";
import { withMemory } from "@bettermemory/core/claude-agent-sdk";
import { describe, expect, it } from "vitest";

import { seededMemory } from "./_utils/seeded-memory.ts";

describe.skipIf((process.env["ANTHROPIC_API_KEY"] ?? "") === "")(
  "Claude Agent SDK with a real model",
  () => {
    it("answers from the memory injected at session start", async () => {
      const messages = query({
        prompt: "What is my favourite drink? Answer in three words or fewer.",
        options: {
          ...(await withMemory(seededMemory(), {
            sessionId: "live-claude-agent-sdk",
            userId: "alice",
            append: "You are a terse assistant.",
          })),
          model: process.env["LIVE_ANTHROPIC_MODEL"] ?? "claude-opus-5-5",
          maxTurns: 2,
          maxBudgetUsd: 0.25,
        },
      });

      const answers: string[] = [];
      for await (const message of messages)
        if (message.type === "result")
          answers.push(
            message.subtype === "success"
              ? message.result
              : `failed: ${message.errors.join("; ")}`,
          );

      expect(answers.join("\n")).toMatch(/tea/i);
    });
  },
);
