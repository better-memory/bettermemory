import { type z } from "zod";

import { type ToolInputSchema } from "../../../core/define-plugin.ts";

export const vendoredInput = <T>(
  validator: z.ZodType<T, unknown>,
  jsonSchema: Record<string, unknown>,
): ToolInputSchema<T> => ({
  "~standard": {
    version: 1,
    vendor: "bettermemory",
    validate: (value) => validator["~standard"].validate(value),
    jsonSchema: { input: () => jsonSchema, output: () => jsonSchema },
  },
});
