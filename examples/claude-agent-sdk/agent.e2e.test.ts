import { beforeEach, vi } from "vitest";

import { useScenario } from "../../e2e/_utils/scenario.ts";
import { testRemembering } from "../../e2e/_utils/test-remembering.ts";
import { ask } from "./src/agent.ts";

const scenario = useScenario();

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_BASE_URL", scenario.mock.anthropicUrl);
  vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "test");
  vi.stubEnv("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "1");
  vi.stubEnv("HOME", scenario.home);
  vi.stubEnv("CLAUDE_CONFIG_DIR", `${scenario.home}/.claude`);
});

testRemembering(scenario, ask, {
  toolName: (name) => `mcp__bettermemory__${name}`,
});
