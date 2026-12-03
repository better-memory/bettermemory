import citations from "../upstream/prompts/memory-citations-on.md";
import readOutcomeGuidance from "../upstream/prompts/memory-get-read-outcome-guidance.md";
import corpusOutcomeGuidance from "../upstream/prompts/memory-search-corpus-outcome-guidance.md";
import memorySources from "../upstream/prompts/memory-search-sources.md";
import sessionRecallGuidance from "../upstream/prompts/memory-session-recall-guidance.md";

export const memoryToolDescription = (template: string): string =>
  template
    .slice(0, -1)
    .replace("${search}", () => memorySources.slice(0, -1))
    .replace("${files}", () => memorySources.slice(0, -1))
    .replace("${SESSION_RECALL_GUIDANCE}", () =>
      sessionRecallGuidance.slice(0, -1),
    )
    .replace("${GET_READ_OUTCOME_GUIDANCE}", () =>
      readOutcomeGuidance.slice(0, -1),
    )
    .replace("${SEARCH_CORPUS_OUTCOME_GUIDANCE}", () =>
      corpusOutcomeGuidance.slice(0, -1),
    )
    .replace("${describeMemoryCitations(citationsMode)}", () =>
      citations.slice(0, -1),
    );
