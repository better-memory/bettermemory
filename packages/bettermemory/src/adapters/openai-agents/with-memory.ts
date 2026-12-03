import {
  type AgentInputItem,
  type RunItem,
  type Tool,
  tool,
  type ToolInputParameters,
} from "@openai/agents";

import { type Adapter, defineAdapter } from "../../core/define-adapter.ts";
import { type TurnMessage } from "../../core/define-plugin.ts";

export interface OpenAiAgentsMemoryOptions {
  instructions?: string;
}

export interface CompletedRun {
  input: string | AgentInputItem[];
  newItems: RunItem[];
}

export interface OpenAiAgentsMemory {
  instructions: string;
  tools: Tool[];
  rememberRun(run: CompletedRun): Promise<void>;
}

type NonStrictSchema = Extract<
  ToolInputParameters,
  { additionalProperties: true }
>;

type Content = string | { type: string } | readonly { type: string }[];

const textOf = (content: Content): string =>
  [content]
    .flat()
    .flatMap((part) => {
      if (typeof part === "string") return [part];
      return "text" in part && typeof part.text === "string" ? [part.text] : [];
    })
    .join("\n");

const toTurnMessages = (message: AgentInputItem): TurnMessage[] => {
  if (message.type === "function_call_result")
    return [{ role: "tool", text: textOf(message.output) }];
  if (!("role" in message) || message.role === "system") return [];
  const text = textOf(message.content);
  return text === "" ? [] : [{ role: message.role, text }];
};

export const withMemory: Adapter<
  OpenAiAgentsMemoryOptions,
  OpenAiAgentsMemory
> = defineAdapter({
  harness: "openai-agents",
  attach: async (
    session,
    options: OpenAiAgentsMemoryOptions,
  ): Promise<OpenAiAgentsMemory> => {
    const context = await session.sessionStart();
    return {
      instructions: [options.instructions, context]
        .filter((text) => text !== undefined && text !== "")
        .join("\n\n"),
      tools: session.tools.map((descriptor) =>
        tool({
          name: descriptor.name,
          description: descriptor.description,
          parameters: {
            ...descriptor.inputSchema,
            additionalProperties: true,
          } as NonStrictSchema,
          strict: false,
          execute: async (input: unknown) =>
            (await session.callTool(descriptor.name, input)).text,
        }),
      ),
      rememberRun: async ({ input, newItems }) => {
        const inputMessages =
          typeof input === "string"
            ? [{ role: "user" as const, content: input }]
            : input;
        const lastAnswer = inputMessages.findLastIndex(
          (message) => !("role" in message) || message.role !== "user",
        );
        await session.turnEnd({
          messages: [
            ...inputMessages.slice(lastAnswer + 1),
            ...newItems.map((runItem) => runItem.rawItem),
          ].flatMap(toTurnMessages),
        });
      },
    };
  },
});
