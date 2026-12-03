import {
  type HookContext,
  type ToolError,
} from "../../../core/define-plugin.ts";
import {
  InvalidInputError,
  NotFoundError,
} from "../../../core/result/errors.ts";
import { err, ok, type Result } from "../../../core/result/result.ts";
import { type FileEditInput } from "./file-edit-input.ts";

export const applyFileEdit = async (
  ctx: HookContext,
  file: { path: string; template?: string },
  input: FileEditInput,
): Promise<Result<string, ToolError>> => {
  const stored = await ctx.files.read(file.path);
  if (!stored.ok) return stored;
  const current = stored.value?.text ?? file.template ?? "";
  const replaced = (): Result<string, ToolError> => {
    if (input.action === "replace_all") return ok(input.text);
    if (input.old_text === undefined)
      return err(
        new InvalidInputError(
          'old_text is required when action is "replace". To rewrite the whole file, use "replace_all".',
        ),
      );
    const [before, ...rest] = current.split(input.old_text);
    if (rest.length === 0)
      return err(
        new NotFoundError(
          `old_text was not found in ${file.path}. Copy the passage exactly as it appears in the file.`,
        ),
      );
    if (rest.length > 1)
      return err(
        new InvalidInputError(
          `old_text appears ${rest.length} times in ${file.path}. Include more of the surrounding text so it appears once.`,
        ),
      );
    return ok(`${before ?? ""}${input.text}${rest[0] ?? ""}`);
  };
  const next = replaced();
  if (!next.ok) return next;
  const written = await ctx.files.write(
    file.path,
    next.value,
    stored.value === null
      ? { ifNoneMatch: "*" }
      : { ifMatch: stored.value.etag },
  );
  if (!written.ok) return written;
  return ok(`Updated ${file.path}.`);
};
