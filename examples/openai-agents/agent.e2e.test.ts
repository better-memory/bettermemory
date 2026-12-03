import { setTracingDisabled } from "@openai/agents";
import { beforeEach, vi } from "vitest";

import { useScenario } from "../../e2e/_utils/scenario.ts";
import { testRemembering } from "../../e2e/_utils/test-remembering.ts";
import { ask } from "./src/agent.ts";

setTracingDisabled(true);

const scenario = useScenario();

beforeEach(() => {
  vi.stubEnv("OPENAI_BASE_URL", scenario.mock.openaiUrl);
  vi.stubEnv("OPENAI_API_KEY", "test");
});

testRemembering(scenario, ask);
