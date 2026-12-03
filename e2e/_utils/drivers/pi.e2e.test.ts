import { describe, expect, it } from "vitest";

import { useScenario } from "../scenario.ts";
import { pi } from "./pi.ts";

const scenario = useScenario();

describe("pi driver", () => {
  it("answers from the mock and sends it a system prompt", async ({
    annotate,
  }) => {
    await annotate(`pi version: ${await pi.version()}`);
    scenario.mock.script(scenario.token, [{ say: `pong ${scenario.token}` }]);

    const run = await pi.runOnce({
      mockUrl: scenario.mock.url,
      home: scenario.home,
      cwd: scenario.cwd,
      prompt: `ping ${scenario.token}`,
    });

    expect(run.stdout, run.stderr).toContain(`pong ${scenario.token}`);
    const [first] = scenario.mock.requests(scenario.token);
    expect(first?.system).toContain("inside pi");
  }, 120_000);

  it("runs a scripted tool call and sends the result back", async () => {
    scenario.mock.script(scenario.token, [
      {
        callTool: { name: "bash", input: { command: "echo hello-$((40+2))" } },
      },
      { sayToolResult: true },
    ]);

    const run = await pi.runOnce({
      mockUrl: scenario.mock.url,
      home: scenario.home,
      cwd: scenario.cwd,
      prompt: `run it ${scenario.token}`,
    });

    expect(run.stdout, run.stderr).toContain("hello-42");
    const last = scenario.mock.requests(scenario.token).at(-1);
    expect(last?.messages.at(-1)).toMatchObject({ role: "tool" });
  }, 120_000);
});
