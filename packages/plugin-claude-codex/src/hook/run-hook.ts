import {
  type BetterMemoryConfigError,
  err,
  fromThrowable,
  InvalidInputError,
  ok,
  type Result,
} from "@bettermemory/core";
import { z } from "zod";

import { type Dialect, type PluginEnv } from "../memory/dialects.ts";
import { openMemory } from "../memory/open-memory.ts";
import { sessionMarker } from "../memory/session-marker.ts";
import { stderrLogger } from "../memory/stderr-logger.ts";

export type HookEvent = "session-start" | "prompt" | "stop";

const hookInputSchema = z.object({
  session_id: z.string().min(1),
  cwd: z.string().min(1),
  prompt: z.string().optional(),
  last_assistant_message: z.string().nullish(),
});

const contextOutput = (
  hookEventName: "SessionStart" | "UserPromptSubmit",
  additionalContext: string,
) =>
  additionalContext === ""
    ? ""
    : JSON.stringify({
        hookSpecificOutput: { hookEventName, additionalContext },
      });

export const runHook = async (
  event: HookEvent,
  dialect: Dialect,
  stdin: string,
  env: PluginEnv,
): Promise<Result<string, BetterMemoryConfigError | InvalidInputError>> => {
  const json = fromThrowable(
    () => JSON.parse(stdin) as unknown,
    (cause) =>
      new InvalidInputError(
        `The hook input on stdin is not JSON: ${String(cause)}`,
      ),
  );
  if (!json.ok) return json;
  const input = hookInputSchema.safeParse(json.value);
  if (!input.success)
    return err(
      new InvalidInputError(
        `The hook input on stdin is not what ${dialect} sends:\n${z.prettifyError(input.error)}`,
      ),
    );
  const { session_id: sessionId, prompt, last_assistant_message } = input.data;
  const cwd = env.vars["CLAUDE_PROJECT_DIR"] ?? input.data.cwd;
  const memory = await openMemory(dialect, cwd, env);
  if (!memory.ok) return memory;
  const session = memory.value.openSession(sessionId);
  if (!session.ok) return session;
  switch (event) {
    case "session-start": {
      const marked = await sessionMarker(env.home, dialect).write({
        sessionId,
        cwd,
      });
      if (!marked.ok)
        stderrLogger.warn(
          `bettermemory: the memory tools will not know this session: ${marked.error.message}`,
        );
      return ok(
        contextOutput("SessionStart", await session.value.sessionStart()),
      );
    }
    case "prompt":
      return ok(
        contextOutput(
          "UserPromptSubmit",
          await session.value.turnStart({ text: prompt ?? "" }),
        ),
      );
    case "stop":
      await session.value.turnEnd({
        messages:
          last_assistant_message === undefined ||
          last_assistant_message === null ||
          last_assistant_message === ""
            ? []
            : [{ role: "assistant", text: last_assistant_message }],
      });
      return ok("");
  }
};
