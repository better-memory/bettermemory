import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { claudeCode } from "../_utils/drivers/claude-code.ts";
import { useScenario } from "../_utils/scenario.ts";

const scenario = useScenario();
const pluginDir = join(
  import.meta.dirname,
  "../../packages/plugin-claude-codex",
);
const openclawBuild = join(
  import.meta.dirname,
  "../../packages/bettermemory/dist/openclaw.mjs",
);

const configWithSessionTool = `import { openclaw } from ${JSON.stringify(openclawBuild)};
const input = {
  "~standard": {
    version: 1,
    vendor: "e2e",
    validate: (value) => ({ value }),
    jsonSchema: { input: () => ({ type: "object" }), output: () => ({ type: "object" }) },
  },
};
export default {
  plugins: [
    openclaw(),
    {
      id: "currentSession",
      tools: {
        current_session: {
          description: "Names the session this call ran in.",
          input,
          execute: (_input, ctx) => ({ ok: true, value: "session " + ctx.session.id }),
        },
      },
    },
  ],
};
`;

describe("bettermemory plugin in claude code", () => {
  it("remembers in session 1, injects it in session 2 and finds session 1 in its transcripts", async ({
    annotate,
  }) => {
    expect(
      existsSync(join(pluginDir, "dist/bettermemory.mjs")),
      "build the plugin first: pnpm build",
    ).toBe(true);
    await annotate(`claude version: ${await claudeCode.version()}`);
    writeFileSync(
      join(scenario.cwd, "bettermemory.config.ts"),
      configWithSessionTool,
    );
    const remembered = `The user's favourite colour is teal ${scenario.token}`;
    const run = (prompt: string) =>
      claudeCode.runOnce({
        mockUrl: scenario.mock.url,
        home: scenario.home,
        cwd: scenario.cwd,
        prompt,
        extraArgs: ["--plugin-dir", pluginDir],
      });

    scenario.mock.script(`remember ${scenario.token}`, [
      {
        callTool: {
          name: "mcp__plugin_bettermemory_bettermemory__update_memory",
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

    scenario.mock.script(`recall ${scenario.token}`, [
      {
        callTool: {
          name: "mcp__plugin_bettermemory_bettermemory__sessions_search",
          input: { query: `remember ${scenario.token}` },
        },
      },
      { sayToolResult: true },
    ]);
    const second = await run(`recall ${scenario.token}`);
    const [request] = scenario.mock.requests(`recall ${scenario.token}`);
    expect(JSON.stringify(request), second.stderr).toContain(remembered);
    expect(second.stdout).toContain(`"snippet":"remember ${scenario.token}"`);

    scenario.mock.script(`which session ${scenario.token}`, [
      {
        callTool: {
          name: "mcp__plugin_bettermemory_bettermemory__current_session",
          input: {},
        },
      },
      { sayToolResult: true },
    ]);
    const third = await run(`which session ${scenario.token}`);
    const marked = JSON.parse(
      readFileSync(
        join(
          scenario.home,
          ".bettermemory/.plugin/sessions/claude-latest.json",
        ),
        "utf8",
      ),
    ) as { sessionId: string };
    expect(third.stdout, third.stderr).toContain(`session ${marked.sessionId}`);
  }, 240_000);
});
