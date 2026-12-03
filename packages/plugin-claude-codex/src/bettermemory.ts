import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { parseArgs } from "node:util";

import { err, fromThrowable, InvalidInputError, ok } from "@bettermemory/core";
import { z } from "zod";

import { runHook } from "./hook/run-hook.ts";
import { dialects } from "./memory/dialects.ts";
import { serveMcp } from "./mcp/serve-mcp.ts";

const usage =
  "Usage: bettermemory hook session-start|prompt|stop [--dialect claude|codex]\n       bettermemory mcp [--dialect claude|codex]\nWithout --dialect it is codex when PLUGIN_ROOT is set (only Codex sets it), else claude.";

const commandSchema = z.union([
  z.tuple([z.literal("hook"), z.enum(["session-start", "prompt", "stop"])]),
  z.tuple([z.literal("mcp")]),
]);

const run = async () => {
  const args = fromThrowable(
    () =>
      parseArgs({
        allowPositionals: true,
        options: { dialect: { type: "string" } },
      }),
    (cause) => new InvalidInputError(`${String(cause)}\n${usage}`),
  );
  if (!args.ok) return args;
  // oxlint-disable-next-line node/no-process-env -- the command's entry point is the edge that reads the environment
  const env = { home: homedir(), vars: process.env };
  const command = commandSchema.safeParse(args.value.positionals);
  const dialect = z
    .enum(Object.keys(dialects) as [keyof typeof dialects])
    .safeParse(
      args.value.values.dialect ??
        (env.vars["PLUGIN_ROOT"] === undefined ? "claude" : "codex"),
    );
  if (!command.success || !dialect.success)
    return err(new InvalidInputError(usage));
  if (command.data[0] === "mcp")
    return serveMcp(
      dialect.data,
      env.vars["CLAUDE_PROJECT_DIR"] ??
        (dialect.data === "codex" ? undefined : process.cwd()),
      env,
    );
  const stdin = fromThrowable(
    () => readFileSync(0, "utf8"),
    (cause) =>
      new InvalidInputError(
        `Could not read the hook input on stdin: ${String(cause)}`,
      ),
  );
  if (!stdin.ok) return stdin;
  const printed = await runHook(
    command.data[1],
    dialect.data,
    stdin.value,
    env,
  );
  if (!printed.ok) return printed;
  process.stdout.write(printed.value);
  return ok(undefined);
};

const result = await run();
if (!result.ok) {
  process.stderr.write(`bettermemory: ${result.error.message}\n`);
  process.exitCode = 1;
}
