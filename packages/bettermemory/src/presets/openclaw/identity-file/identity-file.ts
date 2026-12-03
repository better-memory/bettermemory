import { z } from "zod";

import { definePlugin, type Plugin } from "../../../core/define-plugin.ts";
import { ok } from "../../../core/result/result.ts";
import { type Scope } from "../../../core/scope/scope-path.ts";
import { workspaceFileBlock } from "../_utils/workspace-file-block.ts";
import { workspaceTemplate } from "../_utils/workspace-template.ts";
import limits from "../upstream/limits.json" with { type: "json" };
import identityTemplate from "../upstream/templates/IDENTITY.md";

export interface IdentityFileOptions {
  scope?: Scope;
}

export interface SetIdentityInput {
  text: string;
}

const path = "IDENTITY.md";
const template = workspaceTemplate(identityTemplate);
const templateLines = template.split("\n");

export const identityFile = (
  options: IdentityFileOptions = {},
): Plugin<{ set_identity: SetIdentityInput }> =>
  definePlugin({
    id: "identityFile",
    scope: options.scope ?? "user",
    tools: {
      set_identity: {
        description: [
          "Rewrite IDENTITY.md with the full new text. Use this form:",
          templateLines
            .slice(0, templateLines.indexOf("---"))
            .join("\n")
            .trim(),
          ...templateLines.filter((line) =>
            line.startsWith("- Fields are parsed as"),
          ),
        ].join("\n\n"),
        input: z
          .object({ text: z.string().describe("The whole new IDENTITY.md.") })
          .strict(),
        execute: async (input, ctx) => {
          const written = await ctx.files.write(path, input.text);
          if (!written.ok) return written;
          return ok(`Updated ${path}.`);
        },
      },
    },
    hooks: {
      sessionStart: async (ctx) => [
        {
          id: "identityFile",
          priority: 80,
          text: await workspaceFileBlock(ctx, {
            path,
            template,
            maxChars: limits.bootstrap.perFileMaxChars.value,
          }),
        },
      ],
    },
  });
