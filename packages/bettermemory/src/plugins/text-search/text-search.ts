import { definePlugin, type Plugin } from "../../core/define-plugin.ts";
import {
  type TranscriptSearchInput,
  type TranscriptSearchPluginOptions,
  transcriptSearchTool,
} from "../_utils/transcript-search-tool.ts";

export const textSearch = (
  options: TranscriptSearchPluginOptions = {},
): Plugin<{ text_search: TranscriptSearchInput }> =>
  definePlugin({
    id: "textSearch",
    scope: options.scope ?? "user",
    requires: ["transcripts", "fulltext"],
    tools: {
      text_search: transcriptSearchTool({
        semantic: false,
        limit: options.limit ?? 5,
        queryDescription:
          "Distinctive words or a short phrase from what you are looking for, such as a name, a term or a project. Close spellings still match.",
        description: [
          "Search the transcripts of past sessions for words or phrases, ranked by relevance (BM25, tolerant of small spelling differences).",
          'Use it when the user refers to something from an earlier session ("like we discussed", "the plan from last week", "what did I tell you about...") or when you need a decision, name or detail that is not in this conversation. Search before saying you don\'t know or asking the user to repeat themselves.',
          "Search for a few distinctive words rather than a whole question. If nothing matches, try other words the user might have used.",
          "Returns the best matching messages, each with its session id, message id, role, time and a short excerpt.",
        ].join("\n\n"),
      }),
    },
  });
