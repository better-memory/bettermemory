import { z } from "zod";

import { type Message } from "../../transcripts/transcript-source.ts";

export const messageRowSchema: z.ZodType<Message, unknown> = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant", "tool"]),
  text: z.string(),
  at: z
    .string()
    .nullable()
    .transform((at) => at ?? undefined),
});
