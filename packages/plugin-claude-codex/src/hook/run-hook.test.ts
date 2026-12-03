import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { runHook } from "./run-hook.ts";

const setup = () => {
  const home = mkdtempSync(join(tmpdir(), "bettermemory-hook-"));
  const cwd = join(home, "project");
  mkdirSync(cwd);
  return { home, cwd, env: { home, vars: {} } };
};

const stdin = (fields: Record<string, unknown>) => JSON.stringify(fields);

describe("runHook", () => {
  it("injects the OpenClaw memory at session start with no config", async () => {
    const { home, cwd, env } = setup();
    const userFolder = join(home, ".bettermemory/users", userInfo().username);
    mkdirSync(userFolder, { recursive: true });
    writeFileSync(join(userFolder, "MEMORY.md"), "The user likes teal.");

    const printed = await runHook(
      "session-start",
      "claude",
      stdin({ session_id: "s1", cwd, hook_event_name: "SessionStart" }),
      env,
    );

    expect(printed.ok).toBe(true);
    const output = JSON.parse(printed.ok ? printed.value : "{}") as {
      hookSpecificOutput: { hookEventName: string; additionalContext: string };
    };
    expect(output.hookSpecificOutput.hookEventName).toBe("SessionStart");
    expect(output.hookSpecificOutput.additionalContext).toContain(
      "The user likes teal.",
    );
    expect(
      output.hookSpecificOutput.additionalContext.length,
    ).toBeLessThanOrEqual(10_000);
  });

  it("tells the memory tools which session is current in that folder", async () => {
    const { home, cwd, env } = setup();

    const started = await runHook(
      "session-start",
      "codex",
      stdin({ session_id: "s1", cwd }),
      env,
    );

    expect(started.ok).toBe(true);
    const folder = join(home, ".bettermemory/.plugin/sessions");
    const marks = readdirSync(folder).map(
      (name) => JSON.parse(readFileSync(join(folder, name), "utf8")) as unknown,
    );
    expect(marks).toEqual([
      { sessionId: "s1", cwd },
      { sessionId: "s1", cwd },
    ]);
  });

  it("loads bettermemory.config.ts from the project", async () => {
    const { home, cwd, env } = setup();
    writeFileSync(
      join(cwd, "bettermemory.config.ts"),
      `const note: string = "from the project config";
export default {
  userId: "ada",
  plugins: [{ id: "note", hooks: { sessionStart: () => [{ id: "note", text: note }] } }],
};
`,
    );

    const printed = await runHook(
      "session-start",
      "claude",
      stdin({ session_id: "s1", cwd }),
      env,
    );

    expect(printed).toMatchObject({
      ok: true,
      value: JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "SessionStart",
          additionalContext: "from the project config",
        },
      }),
    });
    expect(readdirSync(join(home, ".bettermemory/users"))).toEqual(["ada"]);
  });

  it("names the problem when the project config is not a config", async () => {
    const { cwd, env } = setup();
    writeFileSync(
      join(cwd, "bettermemory.config.ts"),
      "export default { budget: -1 };\n",
    );

    const printed = await runHook(
      "session-start",
      "claude",
      stdin({ session_id: "s1", cwd }),
      env,
    );

    expect(printed.ok ? "" : printed.error.message).toContain("budget");
  });

  it("prints nothing for a prompt or a stop when no plugin adds to them", async () => {
    const { cwd, env } = setup();

    const prompt = await runHook(
      "prompt",
      "claude",
      stdin({ session_id: "s1", cwd, prompt: "hi" }),
      env,
    );
    const stop = await runHook(
      "stop",
      "claude",
      stdin({ session_id: "s1", cwd, last_assistant_message: "done" }),
      env,
    );

    expect([prompt, stop]).toMatchObject([
      { ok: true, value: "" },
      { ok: true, value: "" },
    ]);
  });

  it("rejects stdin that is not the harness's hook input", async () => {
    const { env } = setup();

    const notJson = await runHook("session-start", "claude", "nope", env);
    const noSession = await runHook(
      "session-start",
      "claude",
      stdin({ cwd: "/x" }),
      env,
    );

    expect(notJson.ok ? "" : notJson.error.message).toContain("not JSON");
    expect(noSession.ok ? "" : noSession.error.message).toContain("session_id");
  });
});
