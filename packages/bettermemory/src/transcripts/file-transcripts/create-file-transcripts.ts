import { z } from "zod";

import { fromThrowable, ok } from "../../core/result/result.ts";
import { parseSessionIds } from "../../core/scope/parse-session-ids.ts";
import {
  decodeId,
  transcriptFolder,
  transcriptPath,
} from "../../core/scope/scope-path.ts";
import { type FileStore } from "../../storage/file-store.ts";
import { type Message, type TranscriptStore } from "../transcript-source.ts";

const messageSchema: z.ZodType<Message, unknown> = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant", "tool"]),
  text: z.string(),
  at: z.string().optional(),
});

const extension = ".jsonl";

export const createFileTranscripts = (files: FileStore): TranscriptStore => ({
  idStability: "stable",
  append: async (sessionId, messages, keys) => {
    const path = transcriptPath({ sessionId, ...keys });
    const lines = messages
      .map((message) => `${JSON.stringify(message)}\n`)
      .join("");
    if (files.append !== undefined) return files.append(path, lines);
    const stored = await files.read(path);
    if (!stored.ok) return stored;
    const written = await files.write(
      path,
      (stored.value?.text ?? "") + lines,
      stored.value === null
        ? { ifNoneMatch: "*" }
        : { ifMatch: stored.value.etag },
    );
    if (!written.ok) return written;
    return ok(undefined);
  },
  getMessages: async (sessionId, options = {}) => {
    const stored = await files.read(
      transcriptPath({
        sessionId,
        userId: options.userId,
        groupId: options.groupId,
      }),
    );
    if (!stored.ok) return stored;
    const messages = (stored.value?.text ?? "")
      .split("\n")
      .filter((line) => line !== "")
      .flatMap((line) => {
        const json = fromThrowable(
          () => JSON.parse(line) as unknown,
          () => undefined,
        );
        const parsed = messageSchema.safeParse(json.ok ? json.value : null);
        return parsed.success ? [parsed.data] : [];
      });
    const cursor =
      options.after === undefined
        ? -1
        : messages.findIndex(({ id }) => id === options.after);
    return ok(messages.slice(cursor + 1).slice(0, options.limit));
  },
  listSessions: async (keys) => {
    const folder = transcriptFolder(keys);
    const listed = await files.list(folder);
    if (!listed.ok) return listed;
    return ok(
      listed.value
        .map((path) => path.slice(folder.length))
        .filter((name) => !name.includes("/") && name.endsWith(extension))
        .flatMap((name) => {
          const ids = parseSessionIds({
            sessionId: decodeId(name.slice(0, -extension.length)),
            userId: keys.userId,
            groupId: keys.userId === undefined ? keys.groupId : undefined,
          });
          return ids.ok ? [ids.value] : [];
        }),
    );
  },
});
