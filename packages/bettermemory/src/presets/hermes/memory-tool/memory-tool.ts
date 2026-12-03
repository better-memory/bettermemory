import { z } from "zod";

import {
  definePlugin,
  type HookContext,
  type Plugin,
  type ToolError,
  type ToolInputSchema,
} from "../../../core/define-plugin.ts";
import {
  InvalidInputError,
  MemoryFullError,
  NotFoundError,
} from "../../../core/result/errors.ts";
import { err, ok, type Result } from "../../../core/result/result.ts";
import { fill } from "../_utils/fill.ts";
import { parseEntries } from "../_utils/parse-entries.ts";
import { stores } from "../_utils/stores.ts";
import { upstream } from "../_utils/upstream.ts";
import { usagePercent } from "../_utils/usage-percent.ts";
import { applyOperations, type Operation } from "./_utils/apply-operations.ts";
import { extractMarkdownEntries } from "./_utils/extract-markdown-entries.ts";

export interface MemoryInput {
  target: "memory" | "user";
  operations: Operation[];
}

const memoryInput: z.ZodType<MemoryInput> = z.object({
  target: z.enum(["memory", "user"]),
  operations: z
    .array(
      z.strictObject({
        action: z.enum(["add", "patch", "remove", "replace"]),
        content: z.string().optional(),
        old_text: z.string().optional(),
      }),
    )
    .min(1),
});

const input: ToolInputSchema<MemoryInput> = {
  "~standard": {
    ...memoryInput["~standard"],
    jsonSchema: {
      input: () => upstream.memorySchema.parameters,
      output: () => upstream.memorySchema.parameters,
    },
  },
};

type Failure = new (message: string) => ToolError;

const count = (value: number) => value.toLocaleString("en-US");

const execute = async (
  { target, operations }: MemoryInput,
  ctx: HookContext,
): Promise<Result<string, ToolError>> => {
  const { path, limit } = stores[target];
  const delimiter = upstream.entryDelimiter;
  if (operations.some(({ action }) => action === "replace"))
    return err(
      new InvalidInputError(
        JSON.stringify({
          error: upstream.errors.replaceRemoved,
          success: false,
        }),
      ),
    );
  const fail = async (
    Kind: Failure,
    body: Record<string, unknown>,
  ): Promise<Result<never, ToolError>> => {
    const previous = await ctx.state.get("failures");
    const failures =
      (previous.ok && typeof previous.value === "number" ? previous.value : 0) +
      1;
    const saved = await ctx.state.set("failures", failures);
    if (!saved.ok) return saved;
    if (failures <= upstream.retryCapAfter)
      return err(new Kind(JSON.stringify({ success: false, ...body })));
    return err(
      new Kind(
        JSON.stringify({
          success: false,
          done: true,
          error: fill(upstream.errors.retryCap, {
            "{self._consolidation_failures}": String(failures),
          }),
        }),
      ),
    );
  };
  const stored = await ctx.files.read(path);
  if (!stored.ok) return stored;
  const text = stored.value?.text ?? "";
  const parsed = parseEntries(text);
  const [onlyEntry = ""] = parsed;
  const entries =
    !text.includes(delimiter) && onlyEntry.length > limit
      ? extractMarkdownEntries(text)
      : parsed;
  const usage = `${count(entries.join(delimiter).length)}/${count(limit)}`;
  const batchFailure = (Kind: Failure, message: string, closest: string[]) =>
    fail(Kind, {
      error: message + upstream.errors.batchSuffix,
      usage,
      ...(closest.length === 0 ? {} : { closest_entries: closest }),
    });
  const applied = applyOperations(entries, operations);
  if (!applied.ok)
    return batchFailure(
      applied.error.missing ? NotFoundError : InvalidInputError,
      applied.error.message,
      applied.error.closest,
    );
  const { working, removed, patched, patchedAfter } = applied.value;
  const [onlyOperation] = operations;
  const single = operations.length === 1 ? onlyOperation : undefined;
  if (entries.length > 0 && working.length === 0 && single?.action !== "remove")
    return batchFailure(
      InvalidInputError,
      fill(upstream.errors.refuseEmpty, { "{label}": path }),
      [],
    );
  const total = working.join(delimiter).length;
  const grows = !(
    operations.every(({ action }) => action === "remove") ||
    (single !== undefined &&
      working.join(delimiter) === entries.join(delimiter))
  );
  if (grows && total > limit) {
    if (single?.action === "add") {
      const added = (single.content ?? "").trim();
      const over = [...entries, added].join(delimiter).length - limit;
      return fail(MemoryFullError, {
        error: fill(upstream.errors.memoryFull, {
          "{self._char_count(target):,}": count(entries.join(delimiter).length),
          "{limit:,}": count(limit),
          "{len(content)}": String(added.length),
          "{over:,}": count(over),
        }),
        current_entries: entries,
        usage,
      });
    }
    return batchFailure(
      MemoryFullError,
      fill(upstream.errors.batchOverBudget, {
        "{len(operations)}": String(operations.length),
        "{_over_limit(new_total, limit)}": fill(
          upstream.batchErrors.overLimit,
          {
            "{new_total:,}": count(total),
            "{limit:,}": count(limit),
            "{new_total - limit:,}": count(total - limit),
          },
        ),
      }),
      [],
    );
  }
  const written = await ctx.files.write(
    path,
    working.join(delimiter),
    stored.value === null
      ? { ifNoneMatch: "*" }
      : { ifMatch: stored.value.etag },
  );
  if (!written.ok) return written;
  const reset = await ctx.state.set("failures", 0);
  if (!reset.ok) return reset;
  return ok(
    JSON.stringify({
      success: true,
      done: true,
      target,
      usage: usagePercent(total, limit),
      entry_count: working.length,
      message: fill(upstream.successMessages.batch, {
        "{len(operations)}": String(operations.length),
      }),
      ...(Object.keys(patched).length === 0
        ? {}
        : { patched_entries: patched, patched_entries_after: patchedAfter }),
      ...(Object.keys(removed).length === 0
        ? {}
        : { removed_entries: removed }),
      note: upstream.successNote,
    }),
  );
};

export const memoryTool = (): Plugin<{ memory: MemoryInput }> =>
  definePlugin<{ memory: MemoryInput }>({
    id: "memoryTool",
    preset: "hermes",
    requires: [
      { plugin: "memoryFile", preset: "hermes" },
      { plugin: "userFile", preset: "hermes" },
    ],
    tools: {
      memory: {
        description: upstream.memorySchema.description,
        input,
        execute,
      },
    },
    hooks: {
      turnEnd: async (ctx) => {
        const reset = await ctx.state.set("failures", 0);
        if (!reset.ok)
          ctx.log.warn(
            `bettermemory could not reset the memory retry count: ${reset.error.message}`,
          );
      },
    },
  });
