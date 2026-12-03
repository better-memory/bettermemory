import { join } from "node:path";

import { contentText } from "@bettermemory/plugin-kit/content-text";
import { jsonlTranscripts } from "@bettermemory/plugin-kit/jsonl-transcripts";
import { type TranscriptSource } from "@bettermemory/core";
import { z } from "zod";

const lineSchema = z.object({
  type: z.enum(["user", "assistant"]),
  uuid: z.string(),
  timestamp: z.string().optional(),
  isSidechain: z.boolean().optional(),
  isMeta: z.boolean().optional(),
  message: z.object({
    content: z.union([
      z.string(),
      z.array(z.object({ type: z.string(), text: z.string().optional() })),
    ]),
  }),
});

const sessionFile = /^[^/]+\/([^/]+)\.jsonl$/u;

export const claudeCodeTranscripts = (
  configDir: string,
  userId: string,
): TranscriptSource =>
  jsonlTranscripts({
    root: join(configDir, "projects"),
    userId,
    idStability: "stable",
    sessionIdOf: (path) => sessionFile.exec(path)?.[1],
    messagesOf: (lines) =>
      lines.flatMap((line) => {
        const parsed = lineSchema.safeParse(line);
        if (!parsed.success) return [];
        const { type, uuid, timestamp, isSidechain, isMeta, message } =
          parsed.data;
        if (isSidechain === true || isMeta === true) return [];
        const text = contentText(message.content);
        return text === ""
          ? []
          : [{ id: uuid, role: type, text, at: timestamp }];
      }),
  });
