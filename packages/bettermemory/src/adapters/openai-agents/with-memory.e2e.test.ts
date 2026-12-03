import { Agent, OpenAIProvider, run, setTracingDisabled } from "@openai/agents";

import { testAdapter } from "../../testing/test-adapter.ts";
import { withMemory } from "./with-memory.ts";

setTracingDisabled(true);

testAdapter(
  "OpenAI Agents SDK",
  async ({ memory, sessionId, userId, prompt, model }) => {
    const openai = new OpenAIProvider({
      baseURL: model.openaiUrl,
      apiKey: "test",
    });
    const { rememberRun, ...agentMemory } = await withMemory(memory, {
      sessionId,
      userId,
    });
    const agent = new Agent({
      name: "conformance",
      model: await openai.getModel("gpt-test"),
      ...agentMemory,
    });
    await rememberRun(await run(agent, prompt));
  },
  { turnStart: false },
);
