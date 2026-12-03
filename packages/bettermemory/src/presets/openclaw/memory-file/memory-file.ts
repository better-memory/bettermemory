import { definePlugin, type Plugin } from "../../../core/define-plugin.ts";
import { type Scope } from "../../../core/scope/scope-path.ts";
import { applyFileEdit } from "../_utils/apply-file-edit.ts";
import {
  fileEditInput,
  type FileEditInput,
} from "../_utils/file-edit-input.ts";
import { agentsSection } from "../_utils/agents-section.ts";
import { workspaceFileBlock } from "../_utils/workspace-file-block.ts";
import limits from "../upstream/limits.json" with { type: "json" };
import framingMemory from "../upstream/prompts/framing-memory.md";

export interface MemoryFileOptions {
  scope?: Scope;
  inject?: "always" | "private" | "never";
}

const path = "MEMORY.md";

export const memoryFile = (
  options: MemoryFileOptions = {},
): Plugin<{ update_memory: FileEditInput }> => {
  const inject = options.inject ?? "private";
  return definePlugin({
    id: "memoryFile",
    scope: options.scope ?? "user",
    tools: {
      update_memory: {
        description: [
          "Edit MEMORY.md: replace a passage, or rewrite the whole file.",
          agentsSection("### MEMORY.md - Durable Facts and Decisions"),
        ].join("\n\n"),
        input: fileEditInput,
        execute: (input, ctx) => applyFileEdit(ctx, { path }, input),
      },
    },
    hooks: {
      sessionStart: async (ctx) =>
        inject === "always" ||
        (inject === "private" && ctx.session.visibility === "private")
          ? [
              {
                id: "memoryFile",
                priority: 60,
                text: await workspaceFileBlock(ctx, {
                  path,
                  maxChars: limits.bootstrap.perFileMaxChars.value,
                  framing: framingMemory.slice(0, -1),
                }),
              },
            ]
          : [],
    },
  });
};
