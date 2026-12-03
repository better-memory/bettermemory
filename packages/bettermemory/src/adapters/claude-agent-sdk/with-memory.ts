import {
  createSdkMcpServer,
  HOOK_EVENTS,
  type HookCallback,
  type HookCallbackMatcher,
  type HookEvent,
  type McpServerConfig,
  tool,
} from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

import { type Adapter, defineAdapter } from "../../core/define-adapter.ts";
import { type TurnMessage } from "../../core/define-plugin.ts";
import { BetterMemoryConfigError } from "../../core/result/errors.ts";

type Hooks = Partial<Record<HookEvent, HookCallbackMatcher[]>>;

export interface ClaudeAgentSdkMemoryOptions {
  append?: string;
  allowedTools?: string[];
  hooks?: Hooks;
  mcpServers?: Record<string, McpServerConfig>;
}

export interface ClaudeAgentSdkMemory {
  systemPrompt: { type: "preset"; preset: "claude_code"; append: string };
  mcpServers: Record<string, McpServerConfig>;
  allowedTools: string[];
  hooks: Hooks;
}

const textBlocks = z.array(
  z.object({ type: z.literal("text"), text: z.string() }),
);

const on = (hook: HookCallback): HookCallbackMatcher[] => [{ hooks: [hook] }];

export const withMemory: Adapter<
  ClaudeAgentSdkMemoryOptions,
  ClaudeAgentSdkMemory
> = defineAdapter({
  harness: "claude-agent-sdk",
  attach: async (
    session,
    options: ClaudeAgentSdkMemoryOptions,
  ): Promise<ClaudeAgentSdkMemory> => {
    const context = await session.sessionStart();
    const turn: TurnMessage[] = [];
    const hooks: Hooks = {
      UserPromptSubmit: on(async (input) => {
        if (input.hook_event_name !== "UserPromptSubmit") return {};
        turn.push({ role: "user", text: input.prompt });
        const additionalContext = await session.turnStart({
          text: input.prompt,
        });
        return additionalContext === ""
          ? {}
          : {
              hookSpecificOutput: {
                hookEventName: "UserPromptSubmit",
                additionalContext,
              },
            };
      }),
      PostToolUse: on(async (input) => {
        if (
          input.hook_event_name !== "PostToolUse" ||
          input.agent_id !== undefined ||
          !input.tool_name.startsWith("mcp__")
        )
          return {};
        const blocks = textBlocks.safeParse(input.tool_response);
        if (blocks.success)
          turn.push({
            role: "tool",
            text: blocks.data.map((block) => block.text).join("\n"),
          });
        return {};
      }),
      PostToolUseFailure: on(async (input) => {
        if (
          input.hook_event_name === "PostToolUseFailure" &&
          input.agent_id === undefined &&
          input.tool_name.startsWith("mcp__")
        )
          turn.push({ role: "tool", text: input.error });
        return {};
      }),
      StopFailure: on(async () => {
        turn.splice(0);
        return {};
      }),
      Stop: on(async (input) => {
        if (input.hook_event_name !== "Stop") return {};
        const messages = turn.splice(0);
        if (input.last_assistant_message !== undefined)
          messages.push({
            role: "assistant",
            text: input.last_assistant_message,
          });
        await session.turnEnd({ messages });
        return {};
      }),
    };
    return {
      systemPrompt: {
        type: "preset",
        preset: "claude_code",
        append: [options.append, context]
          .filter((text) => text !== undefined && text !== "")
          .join("\n\n"),
      },
      mcpServers: {
        ...options.mcpServers,
        bettermemory: createSdkMcpServer({
          name: "bettermemory",
          alwaysLoad: true,
          tools: session.tools.map((descriptor) => {
            const input = z.fromJSONSchema(descriptor.inputSchema);
            if (!(input instanceof z.ZodObject))
              // oxlint-disable-next-line bettermemory/no-throw -- the adapter is the edge, and a tool the SDK can't describe is a misconfiguration
              throw new BetterMemoryConfigError(
                `The tool "${descriptor.name}" needs an object input schema: the Claude Agent SDK only takes object parameters.`,
              );
            return tool(
              descriptor.name,
              descriptor.description,
              input.shape,
              async (args) => {
                const result = await session.callTool(descriptor.name, args);
                return {
                  content: [{ type: "text", text: result.text }],
                  isError: result.isError,
                };
              },
            );
          }),
        }),
      },
      allowedTools: [...(options.allowedTools ?? []), "mcp__bettermemory__*"],
      hooks: Object.fromEntries(
        HOOK_EVENTS.flatMap((event) => {
          const matchers = [
            ...(hooks[event] ?? []),
            ...(options.hooks?.[event] ?? []),
          ];
          return matchers.length === 0 ? [] : [[event, matchers]];
        }),
      ),
    };
  },
});
