import { createOpenAI } from "@ai-sdk/openai";
import { ToolLoopAgent } from "ai";

import { testAdapter } from "../../testing/test-adapter.ts";
import { withMemory } from "./with-memory.ts";

testAdapter("AI SDK", async ({ memory, sessionId, userId, prompt, model }) => {
  const openai = createOpenAI({ baseURL: model.openaiUrl, apiKey: "test" });
  const agent = new ToolLoopAgent({
    model: openai("gpt-test"),
    ...(await withMemory(memory, { sessionId, userId })),
  });
  await agent.generate({ prompt });
});
