import { type EmbedFn, type Plugin } from "../core/define-plugin.ts";
import { type IndexStore } from "../storage/index-store.ts";
import { type TranscriptIndexing } from "./index-transcripts.ts";
import { recordTurns } from "./record-turns.ts";
import {
  type TranscriptSource,
  type TranscriptStore,
} from "./transcript-source.ts";

export interface TranscriptsConfig {
  source: "bettermemory" | false | TranscriptSource;
  index?: false | "fulltext" | { fulltext: true; vector: true };
}

export interface SessionTranscripts {
  source: TranscriptSource;
  indexing?: (TranscriptIndexing & { statePluginId: string }) | undefined;
  recorderId?: string | undefined;
}

interface ResolvedTranscripts {
  session?: SessionTranscripts | undefined;
  recorder?: Plugin | undefined;
  problems: string[];
}

const indexSearches = ["fulltext", "bm25", "fuzzy", "vector"] as const;

export const resolveTranscripts = (
  { source, index: indexMode = "fulltext" }: TranscriptsConfig,
  storage: { index: IndexStore; transcripts: TranscriptStore },
  plugins: readonly Plugin[],
  embed: EmbedFn | undefined,
): ResolvedTranscripts => {
  if (source === false) return { problems: [] };
  const transcriptSource =
    source === "bettermemory" ? storage.transcripts : source;
  const searchesTranscripts = (requirement: (typeof indexSearches)[number]) =>
    plugins.filter(
      ({ requires = [] }) =>
        requires.includes("transcripts") && requires.includes(requirement),
    );
  const vectorIndex =
    typeof indexMode === "object" ||
    (indexMode !== false && searchesTranscripts("vector").length > 0);
  const indexing =
    indexMode === false
      ? undefined
      : {
          source: transcriptSource,
          index: storage.index,
          embed: vectorIndex ? embed : undefined,
        };
  const recorder =
    source === "bettermemory" || indexing !== undefined
      ? recordTurns(
          source === "bettermemory" ? storage.transcripts : undefined,
          indexing,
        )
      : undefined;
  const lacks = (capability: keyof IndexStore["capabilities"]) =>
    !storage.index.capabilities[capability];
  const unindexed =
    indexMode === false
      ? [
          ...new Set(
            indexSearches.flatMap((requirement) =>
              searchesTranscripts(requirement).map(({ id }) => id),
            ),
          ),
        ].map(
          (id) =>
            `Plugin "${id}" searches transcripts through the index, and transcripts.index is false. Remove transcripts.index: false.`,
        )
      : [];
  return {
    session: {
      source: transcriptSource,
      indexing:
        indexing === undefined || recorder === undefined
          ? undefined
          : { ...indexing, statePluginId: recorder.id },
      recorderId: recorder?.id,
    },
    recorder,
    problems: [
      ...unindexed,
      ...(indexMode !== false && lacks("fulltext")
        ? [
            "transcripts.index needs a storage index with fulltext search, and the storage index has none.",
          ]
        : []),
      ...(typeof indexMode === "object" && embed === undefined
        ? [
            "transcripts.index.vector needs an embed function: set betterMemory({ embed }).",
          ]
        : []),
      ...(vectorIndex && lacks("vector")
        ? [
            "transcripts.index.vector needs a storage index with vector search, and the storage index has none.",
          ]
        : []),
    ],
  };
};
