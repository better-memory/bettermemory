import { type EmbedFn, type SessionState } from "../core/define-plugin.ts";
import {
  StorageError,
  type StorageConflictError,
} from "../core/result/errors.ts";
import { fromPromise, ok, type Result } from "../core/result/result.ts";
import { type SessionIds } from "../core/scope/parse-session-ids.ts";
import { type IndexStore } from "../storage/index-store.ts";
import { type SessionSharing } from "./_utils/shared-with.ts";
import { transcriptIndexEntry } from "./_utils/transcript-index-entry.ts";
import { type TranscriptSource } from "./transcript-source.ts";

export interface TranscriptIndexing {
  source: TranscriptSource;
  index: IndexStore;
  embed?: EmbedFn | undefined;
}

export const indexTranscripts = async (
  { source, index, embed }: TranscriptIndexing,
  ids: SessionIds & SessionSharing,
  state: SessionState,
): Promise<Result<number, StorageError | StorageConflictError>> => {
  const cursor = await state.get("indexedThrough");
  if (!cursor.ok) return cursor;
  const messages = await source.getMessages(ids.sessionId, {
    userId: ids.userId,
    groupId: ids.groupId,
    after: typeof cursor.value === "string" ? cursor.value : undefined,
  });
  if (!messages.ok) return messages;
  const last = messages.value.at(-1);
  if (last === undefined) return ok(0);
  const vectors = await fromPromise(
    embed === undefined
      ? Promise.resolve([])
      : embed(messages.value.map(({ text }) => text)),
    (cause) =>
      new StorageError(
        `Could not embed transcript messages: ${String(cause)}`,
        { cause },
      ),
  );
  if (!vectors.ok) return vectors;
  const ensured = await index.ensureCollection(transcriptIndexEntry.collection);
  if (!ensured.ok) return ensured;
  const upserted = await index.upsert(
    transcriptIndexEntry.collection,
    messages.value.map((message, at) => ({
      id: transcriptIndexEntry.id({ ids, messageId: message.id }),
      terms: message.text,
      vector: vectors.value[at],
      keys: transcriptIndexEntry.keys(ids),
    })),
  );
  if (!upserted.ok) return upserted;
  const saved = await state.set("indexedThrough", last.id);
  if (!saved.ok) return saved;
  return ok(messages.value.length);
};
