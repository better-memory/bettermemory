import { definePlugin, type Plugin } from "../../core/define-plugin.ts";
import {
  type TranscriptSearchInput,
  type TranscriptSearchPluginOptions,
  transcriptSearchTool,
} from "../_utils/transcript-search-tool.ts";

export const semanticSearch = (
  options: TranscriptSearchPluginOptions = {},
): Plugin<{ semantic_search: TranscriptSearchInput }> =>
  definePlugin({
    id: "semanticSearch",
    scope: options.scope ?? "user",
    requires: ["transcripts", "embed", "vector"],
    tools: {
      semantic_search: transcriptSearchTool({
        semantic: true,
        limit: options.limit ?? 5,
        queryDescription:
          "A short description of the idea you are looking for, in your own words.",
        description: [
          "Search the transcripts of past sessions by meaning, so a message matches even when it uses different words than your query.",
          'Use it when the user refers to something from an earlier session ("like we discussed", "the plan from last week", "what did I tell you about...") or when you need a decision or detail that is not in this conversation, and you can describe what you are looking for but not the exact words that were used. Search before saying you don\'t know or asking the user to repeat themselves.',
          'Write the query as a short description of the idea, for example "which database we chose for billing and why".',
          "Returns the closest messages, each with its session id, message id, role, time and a short excerpt.",
        ].join("\n\n"),
      }),
    },
  });
