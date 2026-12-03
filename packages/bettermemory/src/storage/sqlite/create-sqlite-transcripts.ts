import { z } from "zod";

import { ok } from "../../core/result/result.ts";
import { parseSessionIds } from "../../core/scope/parse-session-ids.ts";
import { transcriptFolder } from "../../core/scope/scope-path.ts";
import { type TranscriptStore } from "../../transcripts/transcript-source.ts";
import { messageRowSchema } from "../_utils/message-row-schema.ts";
import { parseRows } from "../_utils/parse-rows.ts";
import { type SqliteConnection } from "./sqlite-connection.ts";

const sessionSchema = z.object({ session_id: z.string() });

export const createSqliteTranscripts = (
  sqlite: SqliteConnection,
): TranscriptStore => ({
  idStability: "stable",
  append: (sessionId, messages, keys) =>
    sqlite.batch(
      messages.map(({ id, role, text, at }) => ({
        sql: "INSERT INTO bettermemory_messages (owner, session_id, id, role, text, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (owner, session_id, id) DO NOTHING",
        params: [transcriptFolder(keys), sessionId, id, role, text, at ?? null],
      })),
    ),
  getMessages: async (sessionId, options = {}) => {
    const owner = transcriptFolder(options);
    const rows = await sqlite.query(
      "SELECT id, role, text, at FROM bettermemory_messages WHERE owner = ? AND session_id = ? AND position > coalesce((SELECT position FROM bettermemory_messages WHERE owner = ? AND session_id = ? AND id = ?), 0) ORDER BY position LIMIT ?",
      [
        owner,
        sessionId,
        owner,
        sessionId,
        options.after ?? null,
        options.limit ?? -1,
      ],
    );
    if (!rows.ok) return rows;
    return parseRows(messageRowSchema, rows.value);
  },
  listSessions: async (keys) => {
    const rows = await sqlite.query(
      "SELECT DISTINCT session_id FROM bettermemory_messages WHERE owner = ? ORDER BY session_id",
      [transcriptFolder(keys)],
    );
    if (!rows.ok) return rows;
    const sessions = parseRows(sessionSchema, rows.value);
    if (!sessions.ok) return sessions;
    return ok(
      sessions.value.flatMap(({ session_id: sessionId }) => {
        const ids = parseSessionIds({
          sessionId,
          userId: keys.userId,
          groupId: keys.userId === undefined ? keys.groupId : undefined,
        });
        return ids.ok ? [ids.value] : [];
      }),
    );
  },
});
