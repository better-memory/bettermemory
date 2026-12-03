import { definePlugin, type Plugin } from "../../../core/define-plugin.ts";
import { type Scope } from "../../../core/scope/scope-path.ts";
import { applyFileEdit } from "../_utils/apply-file-edit.ts";
import {
  fileEditInput,
  type FileEditInput,
} from "../_utils/file-edit-input.ts";
import { workspaceFileBlock } from "../_utils/workspace-file-block.ts";
import { workspaceTemplate } from "../_utils/workspace-template.ts";
import limits from "../upstream/limits.json" with { type: "json" };
import framingSoul from "../upstream/prompts/framing-soul.md";
import soulTemplate from "../upstream/templates/SOUL.md";

export interface SoulFileOptions {
  scope?: Scope;
}

const path = "SOUL.md";
const template = workspaceTemplate(soulTemplate);
const templateLines = template.split("\n");

export const soulFile = (
  options: SoulFileOptions = {},
): Plugin<{ update_soul: FileEditInput }> =>
  definePlugin({
    id: "soulFile",
    scope: options.scope ?? "user",
    tools: {
      update_soul: {
        description: [
          "Edit SOUL.md: replace a passage, or rewrite the whole file.",
          ...templateLines.filter(
            (line) =>
              line.startsWith("_This file is yours to evolve.") ||
              line.startsWith("If you change this file, tell the user"),
          ),
        ].join("\n\n"),
        input: fileEditInput,
        execute: (input, ctx) => applyFileEdit(ctx, { path, template }, input),
      },
    },
    hooks: {
      sessionStart: async (ctx) => [
        {
          id: "soulFile",
          priority: 90,
          text: await workspaceFileBlock(ctx, {
            path,
            template,
            maxChars: limits.bootstrap.perFileMaxChars.value,
            framing: framingSoul.slice(0, -1),
          }),
        },
      ],
    },
  });
