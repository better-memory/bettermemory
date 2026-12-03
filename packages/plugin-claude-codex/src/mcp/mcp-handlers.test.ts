import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { runHook } from "../hook/run-hook.ts";
import { mcpHandlers } from "./mcp-handlers.ts";

const whereConfig = (project: string) => `
const input = {
  "~standard": {
    version: 1,
    vendor: "test",
    validate: (value: unknown) => ({ value }),
    jsonSchema: { input: () => ({ type: "object" }), output: () => ({ type: "object" }) },
  },
};
export default {
  plugins: [{
    id: "where",
    tools: {
      where: {
        description: "Says which project and session the call ran in.",
        input,
        execute: (_input: unknown, ctx: { session: { id: string } }) => ({ ok: true, value: "${project}:" + ctx.session.id }),
      },
    },
  }],
};
`;

const setup = () => {
  const home = mkdtempSync(join(tmpdir(), "bettermemory-mcp-"));
  const projects = Object.fromEntries(
    ["a", "b"].map((project) => {
      const cwd = join(home, project);
      mkdirSync(cwd);
      writeFileSync(join(cwd, "bettermemory.config.ts"), whereConfig(project));
      return [project, cwd];
    }),
  );
  return { projects, env: { home, vars: {} } };
};

describe("mcpHandlers", () => {
  it("runs a Codex tool call in the session and project config of the latest session start", async () => {
    const { projects, env } = setup();
    const handlers = await mcpHandlers("codex", undefined, env);
    if (!handlers.ok) throw handlers.error;
    const startIn = (cwd: string | undefined, sessionId: string) =>
      runHook(
        "session-start",
        "codex",
        JSON.stringify({ session_id: sessionId, cwd }),
        env,
      );

    expect(await startIn(projects["a"], "s1")).toMatchObject({ ok: true });
    const inA = await handlers.value.callTool("where", {});
    expect(await startIn(projects["b"], "s2")).toMatchObject({ ok: true });
    const inB = await handlers.value.callTool("where", {});

    expect([inA, inB]).toEqual([
      { text: "a:s1", isError: false },
      { text: "b:s2", isError: false },
    ]);
  });

  it("runs a Claude Code tool call in the session its project's hook started", async () => {
    const { projects, env } = setup();
    const cwd = projects["a"];
    const handlers = await mcpHandlers("claude", cwd, env);
    if (!handlers.ok) throw handlers.error;

    expect(
      await runHook(
        "session-start",
        "claude",
        JSON.stringify({ session_id: "s1", cwd }),
        env,
      ),
    ).toMatchObject({ ok: true });

    expect(await handlers.value.callTool("where", {})).toEqual({
      text: "a:s1",
      isError: false,
    });
  });
});
