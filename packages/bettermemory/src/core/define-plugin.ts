import {
  type StandardJSONSchemaV1,
  type StandardSchemaV1,
} from "@standard-schema/spec";

import { type TranscriptHit } from "../transcripts/search-transcripts.ts";
import { type Message } from "../transcripts/transcript-source.ts";
import {
  type InvalidInputError,
  type NotFoundError,
  type StorageConflictError,
  type StorageError,
  type TaggedError,
} from "./result/errors.ts";
import { type Result } from "./result/result.ts";
import { type ScopedFileStore } from "./scope/create-scoped-file-store.ts";
import { type ScopedIndexStore } from "./scope/create-scoped-index-store.ts";
import {
  type GroupId,
  type SessionId,
  type UserId,
} from "./scope/parse-session-ids.ts";
import { type Scope } from "./scope/scope-path.ts";

type Awaitable<T> = T | Promise<T>;

export type Visibility = "private" | "shared";
export type Capability =
  "fulltext" | "bm25" | "fuzzy" | "vector" | "embed" | "transcripts";
export type PresetName = "openclaw" | "hermes";
export interface PluginRequirement {
  plugin: string;
  preset?: PresetName;
}
export type Requirement = Capability | PluginRequirement;
export type EmbedFn = (texts: string[]) => Promise<number[][]>;
export type Logger = Pick<Console, "debug" | "info" | "warn" | "error">;
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface SessionState {
  get(key: string): Promise<Result<unknown, StorageError>>;
  set(
    key: string,
    value: JsonValue,
  ): Promise<Result<void, StorageError | StorageConflictError>>;
}

export interface TranscriptSearchOptions {
  limit?: number;
  fuzzy?: boolean;
  semantic?: boolean;
  sessionId?: string;
  pastSessionsOnly?: boolean;
}

export interface ScopedTranscripts {
  search(
    query: string,
    options?: TranscriptSearchOptions,
  ): Promise<Result<TranscriptHit[], StorageError | InvalidInputError>>;
  getMessages(
    sessionId: string,
  ): Promise<
    Result<Message[], StorageError | NotFoundError | InvalidInputError>
  >;
}

export interface HookContext {
  session: {
    id: SessionId;
    userId?: UserId | undefined;
    groupId?: GroupId | undefined;
    visibility: Visibility;
  };
  harness?: string;
  files: ScopedFileStore;
  state: SessionState;
  index?: ScopedIndexStore;
  transcripts?: ScopedTranscripts;
  embed?: EmbedFn;
  now(): Date;
  log: Logger;
}

export interface ContextBlock {
  id: string;
  text: string;
  priority?: number;
}

export interface TurnMessage {
  id?: string;
  role: "user" | "assistant" | "tool";
  text: string;
}

export interface TurnInput {
  text: string;
}

export interface CompletedTurn {
  messages: TurnMessage[];
}

export type ToolInputSchema<Input> = StandardSchemaV1<unknown, Input> &
  StandardJSONSchemaV1<unknown, Input>;

export type ToolError = Pick<TaggedError, "_tag" | "message">;

export interface ToolSpec<Input> {
  description: string;
  input: ToolInputSchema<Input>;
  execute(input: Input, ctx: HookContext): Awaitable<Result<string, ToolError>>;
}

export interface Plugin<
  Tools extends Record<string, unknown> = Record<string, unknown>,
> {
  id: string;
  preset?: PresetName;
  scope?: Scope;
  requires?: Requirement[];
  tools?: { [Name in keyof Tools]: ToolSpec<Tools[Name]> };
  hooks?: {
    sessionStart?(ctx: HookContext): Awaitable<ContextBlock[] | void>;
    turnStart?(
      ctx: HookContext,
      turn: TurnInput,
    ): Awaitable<ContextBlock[] | void>;
    turnEnd?(ctx: HookContext, turn: CompletedTurn): Awaitable<void>;
  };
}

export const definePlugin = <
  Tools extends Record<string, unknown> = Record<string, never>,
>(
  plugin: Plugin<Tools>,
): Plugin<Tools> => plugin;
