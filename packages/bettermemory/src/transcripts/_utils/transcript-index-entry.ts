import { z } from "zod";

import { fromThrowable } from "../../core/result/result.ts";
import {
  parseSessionIds,
  type SessionIds,
} from "../../core/scope/parse-session-ids.ts";
import { type SessionSharing, sharedWith } from "./shared-with.ts";

interface TranscriptIndexKey {
  ids: SessionIds;
  messageId: string;
}

const keySchema = z.tuple([
  z.string(),
  z.string(),
  z.string().nullable(),
  z.string().nullable(),
]);

export const transcriptIndexEntry = {
  collection: "transcripts",
  id: ({ ids, messageId }: TranscriptIndexKey): string =>
    JSON.stringify([
      ids.sessionId,
      messageId,
      ids.userId ?? null,
      ids.groupId ?? null,
    ]),
  keys: (session: SessionIds & SessionSharing): Record<string, string> => ({
    sessionId: session.sessionId,
    userId: session.userId ?? "",
    groupId: session.groupId ?? "",
    sharedWith: sharedWith(session) ?? "",
  }),
  parse: (id: string): TranscriptIndexKey | undefined => {
    const json = fromThrowable(
      () => JSON.parse(id) as unknown,
      () => undefined,
    );
    const parsed = keySchema.safeParse(json.ok ? json.value : null);
    if (!parsed.success) return undefined;
    const [sessionId, messageId, userId, groupId] = parsed.data;
    const ids = parseSessionIds({
      sessionId,
      userId: userId ?? undefined,
      groupId: groupId ?? undefined,
    });
    return ids.ok ? { ids: ids.value, messageId } : undefined;
  },
};
