import {
  resolveStorage,
  type StorageConfig,
} from "../storage/resolve-storage.ts";
import {
  resolveTranscripts,
  type TranscriptsConfig,
} from "../transcripts/resolve-transcripts.ts";
import {
  createSession,
  type MemorySession,
  type ResolvedTool,
  type SessionOptions,
} from "./create-session.ts";
import {
  type Capability,
  type EmbedFn,
  type Logger,
  type Plugin,
} from "./define-plugin.ts";
import { BetterMemoryConfigError } from "./result/errors.ts";
import { err, fromThrowable, ok, type Result } from "./result/result.ts";

export interface BetterMemoryConfig {
  storage?: StorageConfig;
  plugins?: ReadonlyArray<Plugin | readonly Plugin[]>;
  budget?: number;
  transcripts?: TranscriptsConfig | false;
  embed?: EmbedFn;
  logger?: Logger;
}

export interface BetterMemory {
  session(options: SessionOptions): MemorySession;
}

export const betterMemory = (config: BetterMemoryConfig): BetterMemory => {
  const storage = resolveStorage(config.storage);
  if (!storage.ok)
    // oxlint-disable-next-line bettermemory/no-throw -- misconfiguration is the one place bettermemory throws
    throw storage.error;
  const { files, index } = storage.value;
  const userPlugins = [
    ...new Map(
      (config.plugins ?? []).flat().map((plugin) => [plugin.id, plugin]),
    ).values(),
  ];
  const transcripts = resolveTranscripts(
    config.transcripts === false
      ? { source: false }
      : (config.transcripts ??
          (userPlugins.some(({ requires = [] }) =>
            requires.includes("transcripts"),
          )
            ? { source: "bettermemory" }
            : { source: false })),
    storage.value,
    userPlugins,
    config.embed,
  );
  const plugins = [
    ...userPlugins,
    ...(transcripts.recorder === undefined ? [] : [transcripts.recorder]),
  ];
  const lacks = (capability: keyof typeof index.capabilities) =>
    index.capabilities[capability]
      ? undefined
      : `a storage index with ${capability} search, and the storage index has none`;
  const unmetRequirementFix: Record<Capability, string | undefined> = {
    fulltext: lacks("fulltext"),
    bm25: lacks("bm25"),
    fuzzy: lacks("fuzzy"),
    vector: lacks("vector"),
    embed:
      config.embed === undefined
        ? "an embed function: set betterMemory({ embed })"
        : undefined,
    transcripts:
      transcripts.session === undefined
        ? "a transcript source, and transcripts are turned off: remove transcripts: false (or source: false), or remove the plugin"
        : undefined,
  };
  const byId = new Map(plugins.map((plugin) => [plugin.id, plugin]));
  const requirementProblems = plugins.flatMap((plugin) =>
    (plugin.requires ?? []).flatMap((requirement) => {
      if (typeof requirement === "string") {
        const fix = unmetRequirementFix[requirement];
        return fix === undefined
          ? []
          : [`Plugin "${plugin.id}" requires ${fix}.`];
      }
      const { plugin: id, preset } = requirement;
      const found = byId.get(id);
      if (
        found !== undefined &&
        (preset === undefined || found.preset === preset)
      )
        return [];
      const given =
        found === undefined
          ? "and plugins has none"
          : `but the "${id}" plugin given is ${found.preset === undefined ? "not from a preset" : `from ${found.preset}`}`;
      return [
        preset === undefined
          ? `Plugin "${plugin.id}" requires a "${id}" plugin, ${given}. Add one to plugins.`
          : `Plugin "${plugin.id}" requires the ${preset} "${id}" plugin, ${given}. Add ${preset}.${id}() to plugins.`,
      ];
    }),
  );
  const toolsByName = Map.groupBy(
    plugins.flatMap((plugin) =>
      Object.entries(plugin.tools ?? {}).map(([name, spec]) => ({
        name,
        pluginId: plugin.id,
        spec,
      })),
    ),
    (tool) => tool.name,
  );
  const checkedTools = [...toolsByName].flatMap(
    ([name, group]): Result<ResolvedTool, string>[] => {
      if (group.length > 1)
        return [
          err(
            `Plugins ${group.map(({ pluginId }) => `"${pluginId}"`).join(" and ")} all define the tool "${name}". Remove all but one of them, or give them the same id so the last one wins.`,
          ),
        ];
      return group.map(({ pluginId, spec }) => {
        const inputSchema = fromThrowable(
          () =>
            structuredClone(
              spec.input["~standard"].jsonSchema.input({ target: "draft-07" }),
            ),
          (cause) => cause,
        );
        if (!inputSchema.ok)
          return err(
            `Plugin "${pluginId}" tool "${name}" has an input schema that cannot be converted to JSON Schema: ${String(inputSchema.error)}`,
          );
        return ok({
          descriptor: {
            name,
            description: spec.description,
            inputSchema: inputSchema.value,
          },
          pluginId,
          spec,
        });
      });
    },
  );
  const problems = [
    ...transcripts.problems,
    ...requirementProblems,
    ...checkedTools.flatMap((checked) => (checked.ok ? [] : [checked.error])),
  ];
  if (problems.length > 0)
    // oxlint-disable-next-line bettermemory/no-throw -- misconfiguration is the one place bettermemory throws
    throw new BetterMemoryConfigError(problems.join("\n"));
  const log = config.logger ?? console;
  if (
    transcripts.session !== undefined &&
    transcripts.session.indexing === undefined &&
    plugins.some(({ requires = [] }) => requires.includes("transcripts"))
  )
    log.info(
      "bettermemory: transcripts.index is false, so searching transcripts reads every transcript in the scope. Remove transcripts.index: false to search an index instead.",
    );
  const sessionConfig = {
    files,
    index,
    transcripts: transcripts.session,
    plugins,
    tools: checkedTools.flatMap((checked) =>
      checked.ok ? [checked.value] : [],
    ),
    budget: config.budget ?? 10_000,
    embed: config.embed,
    log,
  };
  const seen = { ids: false, warned: false };
  return {
    session: (options) => {
      const session = createSession(sessionConfig, options);
      if (!session.ok)
        // oxlint-disable-next-line bettermemory/no-throw -- missing or invalid session ids are misconfiguration
        throw new BetterMemoryConfigError(session.error.message, {
          cause: session.error,
        });
      const hasIds =
        options.userId !== undefined || options.groupId !== undefined;
      const sharesIdlessMemory = !hasIds && seen.ids;
      if (sharesIdlessMemory && !seen.warned)
        log.warn(
          `bettermemory: session "${options.sessionId}" has no userId or groupId, so it reads and writes the memory every id-less session shares, while earlier sessions had ids. Pass userId or groupId to memory.session().`,
        );
      seen.warned ||= sharesIdlessMemory;
      seen.ids ||= hasIds;
      return session.value;
    },
  };
};
