import { join } from "node:path";

import { hostEnv } from "./host-env.ts";
import { isolatedEnv } from "./isolated-env.ts";
import { type CliDriver, runCli } from "./run-cli.ts";

const bin = hostEnv.bin("CLAUDE_BIN", "claude");

export const claudeCode: CliDriver = {
  bin,
  version: async () =>
    (
      await runCli(bin, ["--version"], { env: { PATH: hostEnv.path } })
    ).stdout.trim(),
  runOnce: ({ mockUrl, home, cwd, prompt, extraArgs = [] }) =>
    runCli(
      bin,
      [
        "-p",
        prompt,
        "--output-format",
        "text",
        "--permission-mode",
        "bypassPermissions",
        ...extraArgs,
      ],
      {
        cwd,
        env: isolatedEnv(home, {
          CLAUDE_CONFIG_DIR: join(home, ".claude"),
          ANTHROPIC_BASE_URL: mockUrl,
          ANTHROPIC_AUTH_TOKEN: "e2e-dummy-token",
          CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
          // Lets claude bypass permissions as root, as in a fresh container.
          IS_SANDBOX: "1",
        }),
      },
    ),
};
