import { contentText } from "@bettermemory/plugin-kit/content-text";
import { jsonlTranscripts } from "@bettermemory/plugin-kit/jsonl-transcripts";
import { type Message, type TranscriptSource } from "@bettermemory/core";
import { z } from "zod";

const roles: Record<"user" | "assistant" | "toolResult", Message["role"]> = {
  user: "user",
  assistant: "assistant",
  toolResult: "tool",
};

const entrySchema = z.object({
  type: z.literal("message"),
  id: z.string(),
  timestamp: z.string().optional(),
  message: z.object({
    role: z.enum(["user", "assistant", "toolResult"]),
    content: z.union([
      z.string(),
      z.array(z.object({ type: z.string(), text: z.string().optional() })),
    ]),
  }),
});

const sessionFile = /^[^/_]*_([^/]+)\.jsonl$/u;

export const piTranscripts = (
  sessionDir: string,
  userId: string,
): TranscriptSource =>
  jsonlTranscripts({
    root: sessionDir,
    userId,
    idStability: "stable",
    sessionIdOf: (path) => sessionFile.exec(path)?.[1],
    messagesOf: (lines) =>
      lines.flatMap((line) => {
        const entry = entrySchema.safeParse(line);
        if (!entry.success) return [];
        const { id, timestamp, message } = entry.data;
        const text = contentText(message.content);
        return text === ""
          ? []
          : [{ id, role: roles[message.role], text, at: timestamp }];
      }),
  });
