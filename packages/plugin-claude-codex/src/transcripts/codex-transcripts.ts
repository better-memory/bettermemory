import { createHash } from "node:crypto";
import { join } from "node:path";

import { jsonlTranscripts } from "@bettermemory/plugin-kit/jsonl-transcripts";
import { type TranscriptSource } from "@bettermemory/core";
import { z } from "zod";

const lineSchema = z.object({
  type: z.literal("response_item"),
  timestamp: z.string().optional(),
  payload: z.object({
    type: z.literal("message"),
    role: z.enum(["user", "assistant"]),
    content: z.array(
      z.object({ type: z.string(), text: z.string().optional() }),
    ),
  }),
});

const sessionFile =
  /(?:^|\/)rollout-[^/]*-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/u;

const injectedByCodex = /^\s*<([a-z_]+)>[\s\S]*<\/\1>\s*$/u;

export const codexTranscripts = (
  codexHome: string,
  userId: string,
): TranscriptSource =>
  jsonlTranscripts({
    root: join(codexHome, "sessions"),
    userId,
    idStability: "derived",
    sessionIdOf: (path) => sessionFile.exec(path)?.[1],
    messagesOf: (lines, sessionId) =>
      lines
        .flatMap((line) => {
          const parsed = lineSchema.safeParse(line);
          if (!parsed.success) return [];
          const { timestamp, payload } = parsed.data;
          const text = payload.content
            .flatMap(({ type, text: part }) =>
              (type === "input_text" || type === "output_text") &&
              part !== undefined &&
              !injectedByCodex.test(part)
                ? [part]
                : [],
            )
            .join("\n");
          return text === ""
            ? []
            : [{ role: payload.role, text, at: timestamp }];
        })
        .map((message, position) => ({
          id: createHash("sha256")
            .update(JSON.stringify([sessionId, position, message.text]))
            .digest("base64url")
            .slice(0, 22),
          ...message,
        })),
  });
