import { indexTranscripts } from "../../transcripts/index-transcripts.ts";
import { type SessionTranscripts } from "../../transcripts/resolve-transcripts.ts";
import { searchTranscripts } from "../../transcripts/search-transcripts.ts";
import { type TranscriptKeys } from "../../transcripts/transcript-source.ts";
import {
  type Logger,
  type ScopedTranscripts,
  type SessionState,
  type Visibility,
} from "../define-plugin.ts";
import { NotFoundError, type StorageError } from "../result/errors.ts";
import { err, ok, type Result } from "../result/result.ts";
import {
  parseSessionIds,
  type SessionId,
  type SessionIds,
} from "./parse-session-ids.ts";

interface ScopedTranscriptsOptions {
  transcripts: SessionTranscripts;
  session: SessionIds & { visibility: Visibility };
  owner: TranscriptKeys;
  stateFor: (pluginId: string) => SessionState;
  pastStateFor: (
    sessionId: SessionId,
    pluginId: string,
  ) => Promise<Result<Record<string, unknown> | undefined, StorageError>>;
  log: Logger;
}

export const createScopedTranscripts = ({
  transcripts: { source, indexing, recorderId },
  session: { visibility, ...ids },
  owner,
  stateFor,
  pastStateFor,
  log,
}: ScopedTranscriptsOptions): ScopedTranscripts => {
  const visible =
    visibility === "shared" ? { ...owner, groupId: ids.groupId } : owner;
  return {
    search: async (
      query,
      { pastSessionsOnly = false, sessionId, ...options } = {},
    ) => {
      if (visibility === "shared" && ids.groupId === undefined) return ok([]);
      if (indexing !== undefined && !pastSessionsOnly) {
        const indexed = await indexTranscripts(
          indexing,
          { ...ids, visibility },
          stateFor(indexing.statePluginId),
        );
        if (!indexed.ok)
          log.warn(
            `bettermemory could not index the transcript before searching: ${indexed.error.message}`,
          );
      }
      return searchTranscripts(source, indexing, {
        ...options,
        query,
        owner: visible,
        sharedWith: visibility === "shared" ? ids.groupId : undefined,
        sessionId,
        exclude: pastSessionsOnly ? ids : undefined,
      });
    },
    getMessages: async (sessionId) => {
      const past = parseSessionIds({ sessionId });
      if (!past.ok) return past;
      const shared = visibility === "shared";
      const pastState =
        shared && visible.userId !== undefined && recorderId !== undefined
          ? await pastStateFor(past.value.sessionId, recorderId)
          : ok(undefined);
      if (!pastState.ok) return pastState;
      const readable =
        !shared ||
        (ids.groupId !== undefined &&
          (visible.userId === undefined ||
            pastState.value?.sharedWith === ids.groupId));
      const read = readable
        ? await source.getMessages(past.value.sessionId, visible)
        : ok([]);
      if (!read.ok || read.value.length > 0) return read;
      return err(
        new NotFoundError(`There is no past session "${sessionId}" to read.`),
      );
    },
  };
};
