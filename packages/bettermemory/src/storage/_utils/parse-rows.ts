import { type z } from "zod";

import { StorageError } from "../../core/result/errors.ts";
import { err, ok, type Result } from "../../core/result/result.ts";

export const parseRows = <Schema extends z.ZodType>(
  schema: Schema,
  rows: unknown[],
): Result<z.output<Schema>[], StorageError> => {
  const parsed = schema.array().safeParse(rows);
  if (!parsed.success)
    return err(
      new StorageError(
        `The database returned rows bettermemory did not expect: ${parsed.error.message}. Run \`npx @bettermemory/core migrate\` and check nothing else writes to the bettermemory_ tables.`,
        { cause: parsed.error },
      ),
    );
  return ok(parsed.data);
};
