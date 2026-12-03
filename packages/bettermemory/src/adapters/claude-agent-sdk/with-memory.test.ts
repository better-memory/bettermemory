import { type HookInput } from "@anthropic-ai/claude-agent-sdk";
import { expect, it } from "vitest";

import { betterMemory } from "../../core/better-memory.ts";
import { type CompletedTurn, definePlugin } from "../../core/define-plugin.ts";
import { inMemory } from "../../storage/in-memory/create-in-memory-storage.ts";
import { type ClaudeAgentSdkMemoryOptions, withMemory } from "./with-memory.ts";

const base = { session_id: "s1", transcript_path: "", cwd: "" };

const attach = async (options: ClaudeAgentSdkMemoryOptions = {}) => {
  const turns: CompletedTurn[] = [];
  const memory = betterMemory({
    storage: inMemory(),
    plugins: [
      definePlugin({
        id: "recorder",
        hooks: {
          turnEnd: (_ctx, turn) => {
            turns.push(turn);
          },
        },
      }),
    ],
  });
  const attached = await withMemory(memory, { sessionId: "s1", ...options });
  const fire = async (input: HookInput) => {
    for (const matcher of attached.hooks[input.hook_event_name] ?? [])
      for (const hook of matcher.hooks)
        await hook(input, undefined, {
          signal: new AbortController().signal,
        });
  };
  return { turns, attached, fire };
};

it("records the main agent's MCP tool results and failures, not built-in tools or a subagent's", async () => {
  const { turns, fire } = await attach();
  await fire({
    ...base,
    hook_event_name: "UserPromptSubmit",
    prompt: "Remember tea.",
  });
  await fire({
    ...base,
    hook_event_name: "PostToolUse",
    tool_name: "Read",
    tool_input: {},
    tool_response: [{ type: "text", text: "subagent note" }],
    tool_use_id: "t1",
    agent_id: "worker",
  });
  await fire({
    ...base,
    hook_event_name: "PostToolUse",
    tool_name: "Read",
    tool_input: {},
    tool_response: { type: "text", file: { content: "a whole file" } },
    tool_use_id: "t2",
  });
  await fire({
    ...base,
    hook_event_name: "PostToolUse",
    tool_name: "Bash",
    tool_input: {},
    tool_response: [{ type: "text", text: "a whole build log" }],
    tool_use_id: "t6",
  });
  await fire({
    ...base,
    hook_event_name: "PostToolUse",
    tool_name: "mcp__bettermemory__memory_search",
    tool_input: {},
    tool_response: [{ type: "text", text: "No results." }],
    tool_use_id: "t3",
  });
  await fire({
    ...base,
    hook_event_name: "PostToolUseFailure",
    tool_name: "Bash",
    tool_input: {},
    tool_use_id: "t5",
    error: "Exit code 1: a whole build log",
  });
  await fire({
    ...base,
    hook_event_name: "PostToolUseFailure",
    tool_name: "mcp__bettermemory__update_memory",
    tool_input: {},
    tool_use_id: "t4",
    error: "MemoryFullError: MEMORY.md is full",
  });
  await fire({
    ...base,
    hook_event_name: "Stop",
    stop_hook_active: false,
    last_assistant_message: "Memory is full.",
  });
  expect(turns).toEqual([
    {
      messages: [
        { role: "user", text: "Remember tea." },
        { role: "tool", text: "No results." },
        { role: "tool", text: "MemoryFullError: MEMORY.md is full" },
        { role: "assistant", text: "Memory is full." },
      ],
    },
  ]);
});

it("drops a turn that failed before the next one starts", async () => {
  const { turns, fire } = await attach();
  await fire({ ...base, hook_event_name: "UserPromptSubmit", prompt: "One." });
  await fire({ ...base, hook_event_name: "StopFailure", error: "overloaded" });
  await fire({ ...base, hook_event_name: "UserPromptSubmit", prompt: "Two." });
  await fire({
    ...base,
    hook_event_name: "Stop",
    stop_hook_active: false,
    last_assistant_message: "Done.",
  });
  expect(turns.at(-1)?.messages).toEqual([
    { role: "user", text: "Two." },
    { role: "assistant", text: "Done." },
  ]);
});

it("keeps the developer's own hooks and MCP servers next to memory's", async () => {
  const seen: string[] = [];
  const { turns, attached, fire } = await attach({
    hooks: {
      Stop: [
        {
          hooks: [
            async (input) => {
              seen.push(input.hook_event_name);
              return {};
            },
          ],
        },
      ],
    },
    mcpServers: { tickets: { type: "http", url: "http://localhost:1/mcp" } },
  });
  await fire({
    ...base,
    hook_event_name: "Stop",
    stop_hook_active: false,
    last_assistant_message: "Done.",
  });
  expect(seen).toEqual(["Stop"]);
  expect(turns).toHaveLength(1);
  expect(Object.keys(attached.mcpServers)).toEqual(["tickets", "bettermemory"]);
});
