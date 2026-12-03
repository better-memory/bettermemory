import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { hostEnv } from "./host-env.ts";
import { isolatedEnv } from "./isolated-env.ts";
import { type CliDriver, runCli } from "./run-cli.ts";

const bin = hostEnv.bin("PI_BIN", "pi");

const modelsJson = (mockUrl: string): string =>
  JSON.stringify({
    providers: {
      mock: {
        baseUrl: mockUrl,
        api: "anthropic-messages",
        apiKey: "e2e-dummy-key",
        models: [{ id: "mock-model" }],
      },
    },
  });

export const pi: CliDriver = {
  bin,
  version: async () =>
    (
      await runCli(bin, ["--version"], { env: { PATH: hostEnv.path } })
    ).stdout.trim(),
  runOnce: ({ mockUrl, home, cwd, prompt, extraArgs = [] }) => {
    const agentDir = join(home, ".pi", "agent");
    mkdirSync(agentDir, { recursive: true });
    writeFileSync(join(agentDir, "models.json"), modelsJson(mockUrl));
    return runCli(
      bin,
      [
        "-p",
        "--no-session",
        "--model",
        "mock/mock-model",
        "--approve",
        ...extraArgs,
        prompt,
      ],
      {
        cwd,
        env: isolatedEnv(home, {
          PI_CODING_AGENT_DIR: agentDir,
          PI_OFFLINE: "1",
          PI_SKIP_VERSION_CHECK: "1",
          PI_TELEMETRY: "0",
        }),
      },
    );
  },
};
