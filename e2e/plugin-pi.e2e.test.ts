import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { isolatedEnv } from "./_utils/drivers/isolated-env.ts";
import { pi } from "./_utils/drivers/pi.ts";
import { runCli } from "./_utils/drivers/run-cli.ts";
import { useScenario } from "./_utils/scenario.ts";

const scenario = useScenario();
const pluginDir = fileURLToPath(
  new URL("../packages/plugin-pi", import.meta.url),
);
const coreEntry = fileURLToPath(
  new URL("../packages/bettermemory/dist/index.mjs", import.meta.url),
);

interface PresetCase {
  name: string;
  config: string | undefined;
  tool: string;
  input: Record<string, unknown>;
  file: string;
}

const presets: PresetCase[] = [
  {
    name: "the zero-config OpenClaw preset",
    config: undefined,
    tool: "update_memory",
    input: { action: "replace_all" },
    file: "MEMORY.md",
  },
  {
    name: "the basics from bettermemory.config.ts",
    config: `import { userProfile } from ${JSON.stringify(coreEntry)};\nexport default { plugins: [userProfile()] };\n`,
    tool: "update_user_profile",
    input: { action: "replace_all" },
    file: "USER_PROFILE.md",
  },
];

describe("pi extension", () => {
  for (const { name, config, tool, input, file } of presets)
    it(`remembers across Pi sessions with ${name}`, async ({ annotate }) => {
      await annotate(`pi version: ${await pi.version()}`);
      if (config !== undefined)
        writeFileSync(join(scenario.cwd, "bettermemory.config.ts"), config);
      const installed = await runCli(pi.bin, ["install", pluginDir], {
        env: isolatedEnv(scenario.home, {
          PI_CODING_AGENT_DIR: join(scenario.home, ".pi", "agent"),
          PI_OFFLINE: "1",
        }),
      });
      expect(installed.code, installed.stderr).toBe(0);
      const remembered = `The user deploys to Fly.io (${scenario.token}).`;
      scenario.mock.script(scenario.token, [
        { callTool: { name: tool, input: { ...input, text: remembered } } },
        { say: "Saved." },
      ]);

      const first = await pi.runOnce({
        mockUrl: scenario.mock.url,
        home: scenario.home,
        cwd: scenario.cwd,
        prompt: `Remember where I deploy ${scenario.token}`,
      });

      expect(first.stdout, first.stderr).toContain("Saved.");
      const usersDir = join(scenario.home, ".bettermemory", "users");
      const [user = ""] = readdirSync(usersDir);
      expect(readFileSync(join(usersDir, user, file), "utf8")).toContain(
        remembered,
      );

      const secondToken = `${scenario.token}-two`;
      scenario.mock.script(secondToken, [{ say: "Hello again." }]);
      const second = await pi.runOnce({
        mockUrl: scenario.mock.url,
        home: scenario.home,
        cwd: scenario.cwd,
        prompt: `Hi ${secondToken}`,
      });

      expect(second.stdout, second.stderr).toContain("Hello again.");
      expect(scenario.mock.requests(secondToken)[0]?.system).toContain(
        remembered,
      );
    }, 180_000);
});
