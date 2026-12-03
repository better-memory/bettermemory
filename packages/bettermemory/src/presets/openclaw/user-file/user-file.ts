import { definePlugin, type Plugin } from "../../../core/define-plugin.ts";
import { type Scope } from "../../../core/scope/scope-path.ts";
import { applyFileEdit } from "../_utils/apply-file-edit.ts";
import {
  fileEditInput,
  type FileEditInput,
} from "../_utils/file-edit-input.ts";
import { agentsSection } from "../_utils/agents-section.ts";
import { workspaceFileBlock } from "../_utils/workspace-file-block.ts";
import { workspaceTemplate } from "../_utils/workspace-template.ts";
import limits from "../upstream/limits.json" with { type: "json" };
import framingUser from "../upstream/prompts/framing-user.md";
import userTemplate from "../upstream/templates/USER.md";

export interface UserFileOptions {
  scope?: Scope;
}

const path = "USER.md";
const template = workspaceTemplate(userTemplate);
const maxChars = Math.min(
  limits.bootstrap.perFileMaxChars.value,
  limits.bootstrap.userMdMaxChars.value,
);

export const userFile = (
  options: UserFileOptions = {},
): Plugin<{ update_user: FileEditInput }> =>
  definePlugin({
    id: "userFile",
    scope: options.scope ?? "user",
    tools: {
      update_user: {
        description: [
          "Edit USER.md: replace a passage, or rewrite the whole file.",
          agentsSection("### USER.md - Durable User Directives"),
        ].join("\n\n"),
        input: fileEditInput,
        execute: (input, ctx) => applyFileEdit(ctx, { path, template }, input),
      },
    },
    hooks: {
      sessionStart: async (ctx) => [
        {
          id: "userFile",
          priority: 70,
          text: await workspaceFileBlock(ctx, {
            path,
            template,
            maxChars,
            framing: framingUser.slice(0, -1),
          }),
        },
      ],
    },
  });
