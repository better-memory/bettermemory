import {
  type GenerateTextOnEndCallback,
  type GenerateTextOnStartCallback,
  jsonSchema,
  type JSONSchema7,
  type ModelMessage,
  type PrepareStepFunction,
  tool,
  type ToolSet,
} from "ai";

import { type ToolResult } from "../../core/call-tool.ts";
import { type Adapter, defineAdapter } from "../../core/define-adapter.ts";
import { type TurnMessage } from "../../core/define-plugin.ts";

export interface AiSdkMemoryOptions {
  instructions?: string;
}

export interface AiSdkMemory {
  instructions: string;
  tools: ToolSet;
  prepareStep: PrepareStepFunction<ToolSet>;
  onStart: GenerateTextOnStartCallback;
  onEnd: GenerateTextOnEndCallback;
}

const textOf = (message: ModelMessage): string[] => {
  if (typeof message.content === "string") return [message.content];
  return message.content.flatMap((part) => {
    if (part.type === "text") return [part.text];
    if (part.type !== "tool-result") return [];
    const { output } = part;
    if (output.type === "text" || output.type === "error-text")
      return [output.value];
    if (output.type === "content")
      return output.value.flatMap((contentPart) =>
        contentPart.type === "text" ? [contentPart.text] : [],
      );
    return output.type === "json" || output.type === "error-json"
      ? [JSON.stringify(output.value)]
      : [];
  });
};

const promptOf = (messages: readonly ModelMessage[]): ModelMessage[] =>
  messages.slice(
    messages.findLastIndex((message) => message.role !== "user") + 1,
  );

const toTurnMessages = (messages: readonly ModelMessage[]): TurnMessage[] =>
  messages.flatMap((message) => {
    if (message.role === "system") return [];
    const text = textOf(message).join("\n");
    return text === "" ? [] : [{ role: message.role, text }];
  });

export const withMemory: Adapter<AiSdkMemoryOptions, AiSdkMemory> =
  defineAdapter({
    harness: "ai-sdk",
    attach: async (
      session,
      options: AiSdkMemoryOptions,
    ): Promise<AiSdkMemory> => {
      const context = await session.sessionStart();
      const prompts = new Map<string, ModelMessage[]>();
      const instructions = [options.instructions, context]
        .filter((text) => text !== undefined && text !== "")
        .join("\n\n");
      return {
        instructions,
        tools: Object.fromEntries(
          session.tools.map((descriptor) => [
            descriptor.name,
            tool({
              description: descriptor.description,
              inputSchema: jsonSchema(descriptor.inputSchema as JSONSchema7),
              execute: (input): Promise<ToolResult> =>
                session.callTool(descriptor.name, input),
              toModelOutput: ({ output }: { output: ToolResult }) => ({
                type: output.isError ? "error-text" : "text",
                value: output.text,
              }),
            }),
          ]),
        ),
        prepareStep: async ({ stepNumber, initialMessages }) => {
          if (stepNumber > 0) return {};
          const turnContext = await session.turnStart({
            text: promptOf(initialMessages).flatMap(textOf).join("\n"),
          });
          return turnContext === ""
            ? {}
            : { instructions: [instructions, turnContext].join("\n\n") };
        },
        onStart: (event) => {
          prompts.set(event.callId, promptOf(event.messages));
        },
        onEnd: async (event) => {
          const prompt = prompts.get(event.callId) ?? [];
          prompts.delete(event.callId);
          await session.turnEnd({
            messages: toTurnMessages([...prompt, ...event.responseMessages]),
          });
        },
      };
    },
  });
