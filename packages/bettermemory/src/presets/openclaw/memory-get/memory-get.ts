import { z } from "zod";

import { definePlugin, type Plugin } from "../../../core/define-plugin.ts";
import { ok } from "../../../core/result/result.ts";
import { type Scope } from "../../../core/scope/scope-path.ts";
import { memoryToolDescription } from "../_utils/memory-tool-description.ts";
import { sliceUtf16Safe } from "../_utils/slice-utf16-safe.ts";
import { vendoredInput } from "../_utils/vendored-input.ts";
import limits from "../upstream/limits.json" with { type: "json" };
import continuationNotice from "../upstream/prompts/memory-get-continuation-notice.md";
import continuationBudgetNotice from "../upstream/prompts/memory-get-continuation-notice-budget.md";
import memoryGetDescription from "../upstream/prompts/memory-get.description.md";
import memoryGetSchema from "../upstream/prompts/memory-get.schema.json" with { type: "json" };

export interface MemoryGetOptions {
  scope?: Scope;
}

export interface MemoryGetInput {
  path: string;
  from?: number | undefined;
  lines?: number | undefined;
  corpus?: "memory" | "wiki" | "all" | undefined;
}

const { defaultLines, maxChars } = limits.memoryGet;

const validator: z.ZodType<MemoryGetInput, unknown> = z
  .object({
    path: z.string(),
    from: z.int().min(1).optional(),
    lines: z.int().min(1).optional(),
    corpus: z.enum(["memory", "wiki", "all"]).optional(),
  })
  .strict();

const input = vendoredInput(validator, memoryGetSchema);

const description = memoryToolDescription(memoryGetDescription);

export const memoryGet = (
  options: MemoryGetOptions = {},
): Plugin<{ memory_get: MemoryGetInput }> =>
  definePlugin({
    id: "memoryGet",
    scope: options.scope ?? "user",
    tools: {
      memory_get: {
        description,
        input,
        execute: async (request, ctx) => {
          const path = request.path.replace(/^\.\//, "");
          const missing = JSON.stringify({
            status: "not_found",
            path,
            text: "",
          });
          if (
            request.corpus === "wiki" ||
            (path === "MEMORY.md" && ctx.session.visibility === "shared") ||
            !(
              path === "MEMORY.md" ||
              path === "USER.md" ||
              (path.startsWith("memory/") && path.endsWith(".md"))
            )
          )
            return ok(missing);
          const stored = await ctx.files.read(path);
          if (!stored.ok)
            return ok(
              JSON.stringify({
                path,
                text: "",
                status: "error",
                code: "MEMORY_READ_FAILED",
                error: stored.error.message,
              }),
            );
          if (stored.value === null) return ok(missing);
          const fileLines = stored.value.text.split("\n");
          if (fileLines.at(-1) === "") fileLines.pop();
          const start = request.from ?? 1;
          const selected = fileLines.slice(
            start - 1,
            start - 1 + (request.lines ?? defaultLines.value),
          );
          const moreLinesRemain =
            start - 1 + selected.length < fileLines.length;
          const sums = selected.reduce<number[]>((running, line) => {
            running.push((running.at(-1) ?? -1) + 1 + line.length);
            return running;
          }, []);
          const overAt = sums.findIndex(
            (sum, at) => at > 0 && sum > maxChars.value,
          );
          const lines = overAt === -1 ? selected.length : overAt;
          const cutLine = (sums[lines - 1] ?? 0) > maxChars.value;
          const excerpt = sliceUtf16Safe(
            selected.slice(0, lines).join("\n"),
            0,
            maxChars.value,
          );
          const nextFrom =
            !cutLine && (moreLinesRemain || lines < selected.length)
              ? start + lines
              : undefined;
          const truncated =
            cutLine || lines < selected.length || moreLinesRemain;
          const notice =
            nextFrom === undefined
              ? continuationBudgetNotice.slice(0, -1)
              : continuationNotice
                  .slice(0, -1)
                  .replace("${params.nextFrom}", () => String(nextFrom));
          return ok(
            JSON.stringify({
              status: "ok",
              text:
                truncated && (excerpt !== "" || cutLine)
                  ? `${excerpt}\n\n${notice}`
                  : excerpt,
              path,
              from: start,
              lines,
              ...(truncated ? { truncated: true } : {}),
              ...(nextFrom === undefined ? {} : { nextFrom }),
            }),
          );
        },
      },
    },
  });
