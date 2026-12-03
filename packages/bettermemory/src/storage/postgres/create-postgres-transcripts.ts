import { z } from "zod";

import { ok } from "../../core/result/result.ts";
import { parseSessionIds } from "../../core/scope/parse-session-ids.ts";
import { transcriptFolder } from "../../core/scope/scope-path.ts";
import { type TranscriptStore } from "../../transcripts/transcript-source.ts";
import { messageRowSchema } from "../_utils/message-row-schema.ts";
import { parseRows } from "../_utils/parse-rows.ts";
import { type PostgresConnection } from "./connect-postgres.ts";

const sessionSchema = z.object({ session_id: z.string() });

export const createPostgresTranscripts = (
  postgres: PostgresConnection,
): TranscriptStore => ({
  idStability: "stable",
  append: async (sessionId, messages, keys) => {
    if (messages.length === 0) return ok(undefined);
    const values = messages.map((_, at) => {
      const [id, role, text, sentAt] = [3, 4, 5, 6].map(
        (column) => `$${column + at * 4}`,
      );
      return `($1, $2, ${id}, ${role}, ${text}, ${sentAt})`;
    });
    const rows = await postgres.query(
      `INSERT INTO bettermemory_messages (owner, session_id, id, role, text, at) VALUES ${values.join(", ")} ON CONFLICT (owner, session_id, id) DO NOTHING`,
      [
        transcriptFolder(keys),
        sessionId,
        ...messages.flatMap(({ id, role, text, at }) => [
          id,
          role,
          text,
          at ?? null,
        ]),
      ],
    );
    if (!rows.ok) return rows;
    return ok(undefined);
  },
  getMessages: async (sessionId, options = {}) => {
    const rows = await postgres.query(
      "SELECT id, role, text, at FROM bettermemory_messages WHERE owner = $1 AND session_id = $2 AND position > coalesce((SELECT position FROM bettermemory_messages WHERE owner = $1 AND session_id = $2 AND id = $3), 0) ORDER BY position LIMIT $4",
      [
        transcriptFolder(options),
        sessionId,
        options.after ?? null,
        options.limit ?? null,
      ],
    );
    if (!rows.ok) return rows;
    return parseRows(messageRowSchema, rows.value);
  },
  listSessions: async (keys) => {
    const rows = await postgres.query(
      "SELECT DISTINCT session_id FROM bettermemory_messages WHERE owner = $1 ORDER BY session_id",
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
