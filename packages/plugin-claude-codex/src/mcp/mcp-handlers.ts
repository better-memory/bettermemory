import { randomUUID } from "node:crypto";

import {
  type BetterMemoryConfigError,
  type MemorySession,
  ok,
  type Result,
} from "@bettermemory/core";

import { type Dialect, dialects, type PluginEnv } from "../memory/dialects.ts";
import { type OpenedMemory, openMemory } from "../memory/open-memory.ts";
import { sessionMarker } from "../memory/session-marker.ts";

export interface McpHandlers {
  instructions: string;
  tools: MemorySession["tools"];
  callTool: MemorySession["callTool"];
}

const pointer =
  "bettermemory's memory tools. The memory itself is in the context from session start; use these tools to read, search and change it.";

export const mcpHandlers = async (
  dialect: Dialect,
  projectDir: string | undefined,
  env: PluginEnv,
): Promise<Result<McpHandlers, BetterMemoryConfigError>> => {
  const marker = sessionMarker(env.home, dialect);
  const opened = new Map<
    string,
    Promise<Result<OpenedMemory, BetterMemoryConfigError>>
  >();
  const memoryAt = (cwd: string | undefined) => {
    const memory = opened.get(cwd ?? "") ?? openMemory(dialect, cwd, env);
    opened.set(cwd ?? "", memory);
    return memory;
  };
  const latest = await marker.read(projectDir);
  const startup = await memoryAt(
    projectDir ?? (latest.ok ? latest.value?.cwd : undefined),
  );
  if (!startup.ok) return startup;
  const fallback = startup.value.openSession(`mcp-${randomUUID()}`);
  if (!fallback.ok) return fallback;
  return ok({
    instructions:
      dialects[dialect].mcpInstructions === "context"
        ? await fallback.value.sessionStart()
        : pointer,
    tools: fallback.value.tools,
    callTool: async (name, input) => {
      const marked = await marker.read(projectDir);
      const mark = marked.ok ? marked.value : undefined;
      if (mark === undefined) return fallback.value.callTool(name, input);
      const memory = await memoryAt(projectDir ?? mark.cwd);
      if (!memory.ok) return { text: memory.error.message, isError: true };
      const session = memory.value.openSession(mark.sessionId);
      if (!session.ok) return { text: session.error.message, isError: true };
      return session.value.callTool(name, input);
    },
  });
};
