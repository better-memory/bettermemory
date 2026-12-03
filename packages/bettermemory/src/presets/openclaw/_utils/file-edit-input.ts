import { z } from "zod";

export interface FileEditInput {
  action: "replace_all" | "replace";
  text: string;
  old_text?: string | undefined;
}

export const fileEditInput: z.ZodType<FileEditInput, unknown> = z
  .object({
    action: z
      .enum(["replace_all", "replace"])
      .describe(
        "replace_all: text becomes the whole file. replace: old_text is swapped for text.",
      ),
    text: z.string().describe("The new text."),
    old_text: z
      .string()
      .min(1)
      .optional()
      .describe(
        "For replace: the exact passage to swap out. It must appear in the file once.",
      ),
  })
  .strict();
