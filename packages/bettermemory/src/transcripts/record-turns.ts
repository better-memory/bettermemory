import { definePlugin, type Plugin } from "../core/define-plugin.ts";
import { sharedWith } from "./_utils/shared-with.ts";
import {
  indexTranscripts,
  type TranscriptIndexing,
} from "./index-transcripts.ts";
import { type TranscriptStore } from "./transcript-source.ts";

export const recordTurns = (
  store: TranscriptStore | undefined,
  indexing: TranscriptIndexing | undefined,
): Plugin =>
  definePlugin({
    id: "bettermemory.transcripts",
    scope: "global",
    hooks: {
      turnEnd: async (ctx, turn) => {
        const { id: sessionId, userId, groupId, visibility } = ctx.session;
        const group = sharedWith({ visibility, groupId });
        const marked = await ctx.state.get("sharedWith");
        const shared =
          marked.ok && (marked.value ?? null) === group
            ? marked
            : await ctx.state.set("sharedWith", group);
        if (!shared.ok)
          ctx.log.warn(
            `bettermemory could not record who the session is shared with: ${shared.error.message}`,
          );
        const digest = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(
            JSON.stringify(
              turn.messages.map(({ id, role, text }) => [id, role, text]),
            ),
          ),
        );
        const turnKey = Array.from(new Uint8Array(digest), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join("");
        const lastTurn = await ctx.state.get("lastTurn");
        const retried = lastTurn.ok && lastTurn.value === turnKey;
        if (store !== undefined && turn.messages.length > 0 && !retried) {
          const at = ctx.now().toISOString();
          const appended = await store.append(
            sessionId,
            turn.messages.map(({ id, role, text }) => ({
              id: id ?? crypto.randomUUID(),
              role,
              text,
              at,
            })),
            { userId, groupId },
          );
          const saved = appended.ok
            ? await ctx.state.set("lastTurn", turnKey)
            : appended;
          if (!saved.ok)
            ctx.log.warn(
              `bettermemory could not record the turn: ${saved.error.message}`,
            );
        }
        if (indexing === undefined) return;
        const indexed = await indexTranscripts(
          indexing,
          { sessionId, userId, groupId, visibility },
          ctx.state,
        );
        if (!indexed.ok)
          ctx.log.warn(
            `bettermemory could not index the transcript: ${indexed.error.message}`,
          );
      },
    },
  });
