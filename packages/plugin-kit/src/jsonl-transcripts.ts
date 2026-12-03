import { readdir, readFile } from "node:fs/promises";
import { join, sep } from "node:path";

import {
  err,
  fromPromise,
  fromThrowable,
  type GetMessagesOptions,
  type Message,
  ok,
  parseSessionIds,
  StorageError,
  type TranscriptSource,
} from "@bettermemory/core";

export interface JsonlLayout {
  root: string;
  userId: string;
  idStability: TranscriptSource["idStability"];
  sessionIdOf(relativePath: string): string | undefined;
  messagesOf(lines: unknown[], sessionId: string): Message[];
}

export const jsonlTranscripts = (layout: JsonlLayout): TranscriptSource => {
  const listFiles = async () => {
    const listed = await fromPromise(
      readdir(layout.root, { recursive: true }),
      (cause) => cause,
    );
    if (
      !listed.ok &&
      listed.error instanceof Error &&
      "code" in listed.error &&
      listed.error.code === "ENOENT"
    )
      return ok([]);
    if (!listed.ok)
      return err(
        new StorageError(
          `Could not list the harness transcripts in ${layout.root}: ${String(listed.error)}`,
          { cause: listed.error },
        ),
      );
    return ok(
      listed.value.flatMap((path) => {
        const relativePath = path.split(sep).join("/");
        const sessionId = layout.sessionIdOf(relativePath);
        return sessionId === undefined ? [] : [{ relativePath, sessionId }];
      }),
    );
  };
  const owns = ({
    userId,
    groupId,
  }: Pick<GetMessagesOptions, "userId" | "groupId">) =>
    userId === layout.userId && groupId === undefined;
  return {
    idStability: layout.idStability,
    listSessions: async (keys) => {
      if (!owns(keys)) return ok([]);
      const files = await listFiles();
      if (!files.ok) return files;
      return ok(
        files.value.flatMap(({ sessionId }) => {
          const ids = parseSessionIds({ sessionId, userId: layout.userId });
          return ids.ok ? [ids.value] : [];
        }),
      );
    },
    getMessages: async (sessionId, options = {}) => {
      if (!owns(options)) return ok([]);
      const files = await listFiles();
      if (!files.ok) return files;
      const file = files.value.find((listed) => listed.sessionId === sessionId);
      if (file === undefined) return ok([]);
      const path = join(layout.root, file.relativePath);
      const text = await fromPromise(
        readFile(path, "utf8"),
        (cause) =>
          new StorageError(
            `Could not read the transcript ${path}: ${String(cause)}`,
            {
              cause,
            },
          ),
      );
      if (!text.ok) return text;
      const lines = text.value.split("\n").flatMap((line) => {
        const parsed = fromThrowable(
          () => JSON.parse(line) as unknown,
          () => undefined,
        );
        return parsed.ok ? [parsed.value] : [];
      });
      const messages = layout.messagesOf(lines, sessionId);
      const cursor =
        options.after === undefined
          ? -1
          : messages.findIndex(({ id }) => id === options.after);
      return ok(messages.slice(cursor + 1).slice(0, options.limit));
    },
  };
};
