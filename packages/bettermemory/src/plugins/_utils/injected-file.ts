import { z } from "zod";

import {
  type ContextBlock,
  type HookContext,
  type ToolInputSchema,
  type ToolSpec,
} from "../../core/define-plugin.ts";
import {
  InvalidInputError,
  MemoryFullError,
  NotFoundError,
  StorageConflictError,
} from "../../core/result/errors.ts";
import { err, ok } from "../../core/result/result.ts";
import { type Scope } from "../../core/scope/scope-path.ts";

export interface InjectedFileOptions {
  scope?: Scope;
  maxChars?: number;
  path?: string;
}

export interface FileEditInput {
  action: "replace_all" | "replace";
  text: string;
  old_text?: string | undefined;
}

export interface InjectedFile {
  sessionStart(ctx: HookContext): Promise<ContextBlock[]>;
  tool: ToolSpec<FileEditInput>;
}

const fileEditInput: ToolInputSchema<FileEditInput> = z.object({
  action: z
    .enum(["replace_all", "replace"])
    .describe(
      "replace_all rewrites the whole file with text. replace swaps old_text for text and keeps the rest.",
    ),
  text: z
    .string()
    .describe(
      "For replace_all, the whole new file. For replace, the text that takes old_text's place (empty to delete it).",
    ),
  old_text: z
    .string()
    .min(1)
    .optional()
    .describe(
      "For replace only: the exact text to change. It must appear exactly once in the file.",
    ),
});

export const injectedFile = (spec: {
  id: string;
  path: string;
  maxChars: number;
  heading: string;
  priority: number;
  description: string;
}): InjectedFile => {
  const { id, path, maxChars } = spec;
  return {
    sessionStart: async (ctx) => {
      if (ctx.session.visibility === "shared") return [];
      const stored = await ctx.files.read(path);
      if (!stored.ok) {
        ctx.log.warn(
          `bettermemory could not read ${path}: ${stored.error.message}`,
        );
        return [];
      }
      const text = stored.value?.text.trim() ?? "";
      if (text === "") return [];
      return [
        { id, text: `${spec.heading}\n\n${text}`, priority: spec.priority },
      ];
    },
    tool: {
      description: spec.description,
      input: fileEditInput,
      execute: async (input, ctx) => {
        const stored = await ctx.files.read(path);
        if (!stored.ok) return stored;
        const current = stored.value?.text ?? "";
        const oldText = input.action === "replace" ? input.old_text : undefined;
        if (input.action === "replace" && oldText === undefined)
          return err(
            new InvalidInputError(
              `replace needs old_text: the exact text in ${path} to change. Nothing was written.`,
            ),
          );
        const found =
          oldText === undefined ? 1 : current.split(oldText).length - 1;
        if (found === 0)
          return err(
            new NotFoundError(
              `old_text does not appear in ${path}. Nothing was written. Copy the text exactly as it is in ${path}, or rewrite the file with replace_all.`,
            ),
          );
        if (found > 1)
          return err(
            new InvalidInputError(
              `old_text appears ${found} times in ${path}. Nothing was written. Include more of the surrounding text so it appears exactly once.`,
            ),
          );
        const next =
          oldText === undefined
            ? input.text
            : current.replace(oldText, () => input.text);
        if (next.length > maxChars)
          return err(
            new MemoryFullError(
              `${path} would be ${next.length} characters, over its ${maxChars}-character limit. Nothing was written. Condense it: merge related lines and drop what no longer holds, then rewrite it with replace_all in under ${maxChars} characters.`,
            ),
          );
        const written = await ctx.files.write(
          path,
          next,
          stored.value === null
            ? { ifNoneMatch: "*" }
            : { ifMatch: stored.value.etag },
        );
        if (!written.ok && written.error._tag === "StorageConflictError")
          return err(
            new StorageConflictError(
              `${path} changed while you were editing it. Nothing was written. Retry the call.`,
            ),
          );
        if (!written.ok) return written;
        return ok(`Saved ${path} (${next.length}/${maxChars} characters).`);
      },
    },
  };
};
