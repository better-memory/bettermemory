import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { userInfo } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { codex } from "../_utils/drivers/codex.ts";
import { isolatedEnv } from "../_utils/drivers/isolated-env.ts";
import { runCli } from "../_utils/drivers/run-cli.ts";
import { useScenario } from "../_utils/scenario.ts";

const scenario = useScenario();
const pluginDir = join(
  import.meta.dirname,
  "../../packages/plugin-claude-codex",
);

const installPlugin = async (home: string) => {
  const marketplace = join(home, "marketplace");
  const { files } = JSON.parse(
    readFileSync(join(pluginDir, "package.json"), "utf8"),
  ) as { files: string[] };
  for (const file of files)
    cpSync(
      join(pluginDir, file),
      join(marketplace, "plugins/bettermemory", file),
      {
        recursive: true,
      },
    );
  mkdirSync(join(marketplace, ".claude-plugin"));
  writeFileSync(
    join(marketplace, ".claude-plugin/marketplace.json"),
    JSON.stringify({
      name: "bettermemory-local",
      owner: { name: "bettermemory" },
      plugins: [{ name: "bettermemory", source: "./plugins/bettermemory" }],
    }),
  );
  const codexHome = join(home, ".codex");
  mkdirSync(codexHome);
  const env = isolatedEnv(home, { CODEX_HOME: codexHome });
  const added = await runCli(
    codex.bin,
    ["plugin", "marketplace", "add", marketplace],
    { env },
  );
  expect(added.code, added.stderr).toBe(0);
  const installed = await runCli(
    codex.bin,
    ["plugin", "add", "bettermemory@bettermemory-local"],
    { env },
  );
  expect(installed.code, installed.stderr).toBe(0);
};

describe("bettermemory plugin in codex", () => {
  it("remembers in session 1 and injects it in session 2", async ({
    annotate,
  }) => {
    expect(
      existsSync(join(pluginDir, "dist/bettermemory.mjs")),
      "build the plugin first: pnpm build",
    ).toBe(true);
    await annotate(`codex version: ${await codex.version()}`);
    await installPlugin(scenario.home);
    const remembered = `The user's favourite colour is teal ${scenario.token}`;
    const run = (prompt: string) =>
      codex.runOnce({
        mockUrl: scenario.mock.url,
        home: scenario.home,
        cwd: scenario.cwd,
        prompt,
      });

    scenario.mock.script(`remember ${scenario.token}`, [
      {
        callTool: {
          namespace: "mcp__bettermemory",
          name: "update_memory",
          input: { action: "replace_all", text: remembered },
        },
      },
      { sayToolResult: true },
    ]);
    const first = await run(`remember ${scenario.token}`);
    expect(first.stdout, first.stderr).toContain("Updated MEMORY.md.");
    const memoryFile = join(
      scenario.home,
      ".bettermemory/users",
      userInfo().username,
      "MEMORY.md",
    );
    expect(readFileSync(memoryFile, "utf8")).toBe(remembered);

    scenario.mock.script(`recall ${scenario.token}`, [{ say: "ok" }]);
    const second = await run(`recall ${scenario.token}`);
    expect(second.stdout, second.stderr).toContain("ok");
    const [request] = scenario.mock.requests(`recall ${scenario.token}`);
    expect(JSON.stringify(request)).toContain(remembered);
  }, 240_000);
});
