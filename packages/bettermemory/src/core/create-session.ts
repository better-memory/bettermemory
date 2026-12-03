import { type FileStore } from "../storage/file-store.ts";
import { type IndexStore } from "../storage/index-store.ts";
import { type SessionTranscripts } from "../transcripts/resolve-transcripts.ts";
import { type TranscriptKeys } from "../transcripts/transcript-source.ts";
import { runHooks } from "./_utils/run-hooks.ts";
import { sessionRecord } from "./_utils/session-record.ts";
import { type BoundTool, callTool, type ToolResult } from "./call-tool.ts";
import {
  type CompletedTurn,
  type EmbedFn,
  type HookContext,
  type Logger,
  type Plugin,
  type Capability,
  type SessionState,
  type ToolSpec,
  type TurnInput,
  type Visibility,
} from "./define-plugin.ts";
import {
  type InvalidInputError,
  type MissingScopeIdError,
  type StorageError,
} from "./result/errors.ts";
import { ok, type Result } from "./result/result.ts";
import { createScopedFileStore } from "./scope/create-scoped-file-store.ts";
import { createScopedIndexStore } from "./scope/create-scoped-index-store.ts";
import { createScopedTranscripts } from "./scope/create-scoped-transcripts.ts";
import { parseSessionIds, type SessionId } from "./scope/parse-session-ids.ts";
import { scopeRoot, sessionRecordPath } from "./scope/scope-path.ts";
import { startSession } from "./start-session.ts";

export interface SessionOptions {
  sessionId: string;
  userId?: string | undefined;
  groupId?: string | undefined;
  visibility?: Visibility | undefined;
  harness?: string | undefined;
}

export interface ToolDescriptor {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface MemorySession {
  sessionStart(): Promise<string>;
  turnStart(turn: TurnInput): Promise<string>;
  tools: ToolDescriptor[];
  callTool(name: string, input: unknown): Promise<ToolResult>;
  turnEnd(turn: CompletedTurn): Promise<void>;
}

export interface ResolvedTool {
  descriptor: ToolDescriptor;
  pluginId: string;
  spec: ToolSpec<unknown>;
}

export interface SessionConfig {
  files: FileStore;
  index: IndexStore;
  transcripts?: SessionTranscripts | undefined;
  plugins: readonly Plugin[];
  tools: readonly ResolvedTool[];
  budget: number;
  embed?: EmbedFn | undefined;
  log: Logger;
}

export interface BoundPlugin {
  plugin: Plugin;
  ctx: HookContext;
}

const indexRequirements: Capability[] = ["fulltext", "bm25", "fuzzy", "vector"];

export const createSession = (
  config: SessionConfig,
  options: SessionOptions,
): Result<MemorySession, InvalidInputError | MissingScopeIdError> => {
  const ids = parseSessionIds(options);
  if (!ids.ok) return ids;
  const recordPath = sessionRecordPath(ids.value);
  if (!recordPath.ok) return recordPath;
  const record = sessionRecord(config.files, recordPath.value);
  const session = {
    id: ids.value.sessionId,
    userId: ids.value.userId,
    groupId: ids.value.groupId,
    visibility: options.visibility ?? "private",
  };
  const stateFor = (pluginId: string): SessionState => ({
    get: async (key) => {
      const current = await record.read();
      if (!current.ok) return current;
      return ok(current.value.state[pluginId]?.[key]);
    },
    set: async (key, value) => {
      const saved = await record.update((current) => ({
        ...current,
        state: {
          ...current.state,
          [pluginId]: { ...current.state[pluginId], [key]: value },
        },
      }));
      if (!saved.ok) return saved;
      return ok(undefined);
    },
  });
  const pastStateFor = async (
    sessionId: SessionId,
    pluginId: string,
  ): Promise<Result<Record<string, unknown> | undefined, StorageError>> => {
    const path = sessionRecordPath({ ...ids.value, sessionId });
    if (!path.ok) return ok(undefined);
    const past = await sessionRecord(config.files, path.value).read();
    if (!past.ok) return past;
    return ok(past.value.state[pluginId]);
  };
  const { transcripts } = config;
  const { userId, groupId } = ids.value;
  const bound: BoundPlugin[] = [];
  for (const plugin of config.plugins) {
    const scope = plugin.scope ?? "user";
    const root = scopeRoot(scope, ids.value);
    if (!root.ok) return root;
    const requires = new Set(plugin.requires);
    const transcriptOwner: TranscriptKeys =
      root.value === "global/"
        ? { userId, groupId }
        : scope === "user"
          ? { userId }
          : { groupId };
    bound.push({
      plugin,
      ctx: {
        session,
        ...(options.harness === undefined ? {} : { harness: options.harness }),
        files: createScopedFileStore(config.files, root.value),
        state: stateFor(plugin.id),
        ...(indexRequirements.some((name) => requires.has(name))
          ? {
              index: createScopedIndexStore(
                config.index,
                root.value,
                plugin.id,
              ),
            }
          : {}),
        ...(transcripts === undefined || !requires.has("transcripts")
          ? {}
          : {
              transcripts: createScopedTranscripts({
                transcripts,
                session: { ...ids.value, visibility: session.visibility },
                owner: transcriptOwner,
                stateFor,
                pastStateFor,
                log: config.log,
              }),
            }),
        ...(config.embed === undefined ? {} : { embed: config.embed }),
        now: () => new Date(),
        log: config.log,
      },
    });
  }
  const tools = new Map(
    bound.flatMap(({ plugin, ctx }) =>
      config.tools
        .filter(({ pluginId }) => pluginId === plugin.id)
        .map(
          ({ descriptor, spec }) =>
            [descriptor.name, { spec, ctx } satisfies BoundTool] as const,
        ),
    ),
  );
  return ok({
    sessionStart: () => startSession(record, bound, config.budget, config.log),
    turnStart: async (turn) => {
      const blocks = await runHooks(
        bound,
        "turnStart",
        config.log,
        async ({ plugin, ctx }) =>
          (await plugin.hooks?.turnStart?.(ctx, turn)) ?? [],
      );
      return blocks
        .flat()
        .map(({ text }) => text)
        .filter((text) => text !== "")
        .join("\n\n");
    },
    tools: config.tools.map(({ descriptor }) => descriptor),
    callTool: (name, input) => callTool(tools, name, input, config.log),
    turnEnd: async (turn) => {
      await runHooks(bound, "turnEnd", config.log, ({ plugin, ctx }) =>
        plugin.hooks?.turnEnd?.(ctx, turn),
      );
    },
  });
};
