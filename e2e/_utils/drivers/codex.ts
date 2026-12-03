import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { hostEnv } from "./host-env.ts";
import { isolatedEnv } from "./isolated-env.ts";
import { type CliDriver, runCli } from "./run-cli.ts";

// The ChatGPT desktop app ships a Codex CLI that a shell alias often points at.
const bin = hostEnv.bin(
  "CODEX_BIN",
  "codex",
  "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex",
);
const DUMMY_KEY = "e2e-dummy-key";

const configToml = (mockUrl: string): string => `model = "gpt-5"
model_provider = "mock"

[model_providers.mock]
name = "mock"
base_url = "${mockUrl}/v1"
wire_api = "responses"
requires_openai_auth = true
`;

export const codex: CliDriver = {
  bin,
  version: async () =>
    (
      await runCli(bin, ["--version"], { env: { PATH: hostEnv.path } })
    ).stdout.trim(),
  runOnce: async ({ mockUrl, home, cwd, prompt, extraArgs = [] }) => {
    const codexHome = join(home, ".codex");
    mkdirSync(codexHome, { recursive: true });
    const configPath = join(codexHome, "config.toml");
    const ours = configToml(mockUrl);
    const existing = existsSync(configPath)
      ? readFileSync(configPath, "utf8")
      : "";
    writeFileSync(
      configPath,
      existing.startsWith(ours) ? existing : `${ours}\n${existing}`,
    );
    const env = isolatedEnv(home, { CODEX_HOME: codexHome });
    const loggedIn = await runCli(bin, ["login", "--with-api-key"], {
      env,
      input: DUMMY_KEY,
    });
    if (loggedIn.code !== 0) return loggedIn;
    return runCli(
      bin,
      [
        "exec",
        "--skip-git-repo-check",
        "--ephemeral",
        "--dangerously-bypass-hook-trust",
        "--dangerously-bypass-approvals-and-sandbox",
        ...extraArgs,
        prompt,
      ],
      { cwd, env },
    );
  },
};
