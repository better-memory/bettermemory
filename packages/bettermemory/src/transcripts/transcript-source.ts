import {
  type StorageConflictError,
  type StorageError,
} from "../core/result/errors.ts";
import { type Result } from "../core/result/result.ts";
import { type TurnMessage } from "../core/define-plugin.ts";
import {
  type SessionId,
  type SessionIds,
} from "../core/scope/parse-session-ids.ts";

export interface Message {
  id: string;
  role: TurnMessage["role"];
  text: string;
  at?: string | undefined;
}

export type TranscriptKeys = Pick<SessionIds, "userId" | "groupId">;

export interface GetMessagesOptions extends TranscriptKeys {
  after?: string | undefined;
  limit?: number | undefined;
}

export interface TranscriptSource {
  listSessions(
    keys: TranscriptKeys,
  ): Promise<Result<SessionIds[], StorageError>>;
  getMessages(
    sessionId: SessionId,
    options?: GetMessagesOptions,
  ): Promise<Result<Message[], StorageError>>;
  idStability: "stable" | "derived";
}

export interface TranscriptStore extends TranscriptSource {
  append(
    sessionId: SessionId,
    messages: Message[],
    keys: TranscriptKeys,
  ): Promise<Result<void, StorageError | StorageConflictError>>;
}
