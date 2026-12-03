import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { query } from "@anthropic-ai/claude-agent-sdk";
import { afterAll } from "vitest";

import { testAdapter } from "../../testing/test-adapter.ts";
import { withMemory } from "./with-memory.ts";

const home = mkdtempSync(join(tmpdir(), "bettermemory-claude-sdk-"));
afterAll(() => {
  rmSync(home, { recursive: true, force: true });
});

testAdapter(
  "Claude Agent SDK",
  async ({ memory, sessionId, userId, prompt, model }) => {
    const messages = query({
      prompt,
      options: {
        cwd: home,
        env: {
          PATH: process.env["PATH"] ?? "",
          HOME: home,
          CLAUDE_CONFIG_DIR: join(home, ".claude"),
          ANTHROPIC_BASE_URL: model.anthropicUrl,
          ANTHROPIC_AUTH_TOKEN: "test",
          CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
        },
        ...(await withMemory(memory, { sessionId, userId })),
      },
    });
    for await (const message of messages)
      if (message.type === "result" && message.subtype !== "success")
        throw new Error(`the turn failed: ${JSON.stringify(message)}`);
  },
  { toolName: (name) => `mcp__bettermemory__${name}` },
);
