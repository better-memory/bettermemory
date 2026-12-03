import { InvalidInputError, StorageError } from "../core/result/errors.ts";
import { err, fromPromise, ok, type Result } from "../core/result/result.ts";
import {
  type SessionId,
  type SessionIds,
} from "../core/scope/parse-session-ids.ts";
import { type TranscriptIndexing } from "./index-transcripts.ts";
import { transcriptIndexEntry } from "./_utils/transcript-index-entry.ts";
import {
  type Message,
  type TranscriptKeys,
  type TranscriptSource,
} from "./transcript-source.ts";

export interface TranscriptHit {
  sessionId: SessionId;
  message: Message;
  score: number;
}

export interface TranscriptSearch {
  query: string;
  owner: TranscriptKeys;
  sharedWith?: string | undefined;
  limit?: number | undefined;
  fuzzy?: boolean | undefined;
  semantic?: boolean | undefined;
  sessionId?: string | undefined;
  exclude?: SessionIds | undefined;
}

export const searchTranscripts = async (
  source: TranscriptSource,
  indexing: TranscriptIndexing | undefined,
  {
    query,
    owner,
    sharedWith,
    limit = 10,
    fuzzy,
    semantic,
    sessionId: onlySessionId,
    exclude,
  }: TranscriptSearch,
): Promise<Result<TranscriptHit[], StorageError | InvalidInputError>> => {
  const kept = (sessionId: string): boolean =>
    sessionId !== exclude?.sessionId &&
    (onlySessionId === undefined || sessionId === onlySessionId);
  if (semantic === true && indexing?.embed === undefined)
    return err(
      new InvalidInputError(
        "Semantic search needs a vector index of the transcripts. Set betterMemory({ embed }) and leave transcripts.index on.",
      ),
    );
  if (indexing === undefined) {
    if (owner.groupId !== undefined)
      return err(
        new InvalidInputError(
          "Searching a group's transcripts needs the transcript index. Remove transcripts.index: false.",
        ),
      );
    const sessions = await source.listSessions(owner);
    if (!sessions.ok) return sessions;
    const terms = query.toLowerCase().split(/\s+/u).filter(Boolean);
    const scanned = await Promise.all(
      sessions.value
        .filter(({ sessionId }) => kept(sessionId))
        .map(async ({ sessionId, userId, groupId }) => {
          const messages = await source.getMessages(sessionId, {
            userId,
            groupId,
          });
          if (!messages.ok) return messages;
          return ok(
            messages.value.flatMap((message) => {
              const text = message.text.toLowerCase();
              const score = terms.filter((term) => text.includes(term)).length;
              return score === 0 ? [] : [{ sessionId, message, score }];
            }),
          );
        }),
    );
    for (const result of scanned) if (!result.ok) return result;
    return ok(
      scanned
        .flatMap((result) => (result.ok ? result.value : []))
        .toSorted((a, b) => b.score - a.score)
        .slice(0, limit),
    );
  }
  const { index, embed } = indexing;
  const vectors = await fromPromise(
    semantic === true && embed !== undefined
      ? embed([query])
      : Promise.resolve([]),
    (cause) =>
      new StorageError(`Could not embed the search query: ${String(cause)}`, {
        cause,
      }),
  );
  if (!vectors.ok) return vectors;
  const excluded =
    exclude === undefined
      ? ok([])
      : await source.getMessages(exclude.sessionId, {
          userId: exclude.userId,
          groupId: exclude.groupId,
        });
  if (!excluded.ok) return excluded;
  const filter = {
    ...Object.fromEntries(
      Object.entries(owner).map(([key, id]) => [key, id ?? ""]),
    ),
    ...(onlySessionId === undefined ? {} : { sessionId: onlySessionId }),
    ...(sharedWith === undefined ? {} : { sharedWith }),
  };
  const fetched = limit + excluded.value.length;
  const ranked = await index.search(
    transcriptIndexEntry.collection,
    semantic === true
      ? { vector: vectors.value[0], filter, limit: fetched }
      : {
          text: query,
          fuzzy: fuzzy === true && index.capabilities.fuzzy,
          filter,
          limit: fetched,
        },
  );
  if (!ranked.ok) return ranked;
  const located = ranked.value
    .flatMap(({ id, score }) => {
      const key = transcriptIndexEntry.parse(id);
      return key === undefined || !kept(key.ids.sessionId)
        ? []
        : [{ ...key, score }];
    })
    .slice(0, limit);
  const sessionKey = ({ sessionId, userId, groupId }: SessionIds): string =>
    JSON.stringify([sessionId, userId, groupId]);
  const sessions = new Map(located.map(({ ids }) => [sessionKey(ids), ids]));
  const hydrated = await Promise.all(
    [...sessions].map(async ([key, { sessionId, userId, groupId }]) => {
      const messages = await source.getMessages(sessionId, { userId, groupId });
      return [key, messages.ok ? messages.value : []] as const;
    }),
  );
  const messagesBySession = new Map(hydrated);
  return ok(
    located.flatMap(({ ids, messageId, score }) => {
      const message = messagesBySession
        .get(sessionKey(ids))
        ?.find(({ id }) => id === messageId);
      return message === undefined
        ? []
        : [{ sessionId: ids.sessionId, message, score }];
    }),
  );
};
