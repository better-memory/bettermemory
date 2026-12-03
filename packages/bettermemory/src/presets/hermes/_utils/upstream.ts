import defaultIdentity from "../upstream/prompts/default-identity.md";
import limits from "../upstream/limits.json";
import batchErrors from "../upstream/prompts/memory-batch-errors.json";
import blockHeaders from "../upstream/prompts/memory-block-headers.json";
import blockTemplate from "../upstream/prompts/memory-block.template.md";
import batchOverBudget from "../upstream/prompts/memory-error-batch-over-budget.md";
import batchSuffix from "../upstream/prompts/memory-error-batch-suffix.md";
import memoryFull from "../upstream/prompts/memory-error-full.md";
import refuseEmpty from "../upstream/prompts/memory-error-refuse-empty.md";
import replaceRemoved from "../upstream/prompts/memory-error-replace-removed.md";
import retryCap from "../upstream/prompts/memory-error-retry-cap.md";
import frameMemoryEnabled from "../upstream/prompts/memory-guidance.parts/frame-memory-enabled.md";
import skillsUnavailable from "../upstream/prompts/memory-guidance.parts/skills-unavailable.md";
import guidanceTail from "../upstream/prompts/memory-guidance.parts/tail.md";
import successMessages from "../upstream/prompts/memory-success-messages.json";
import successNote from "../upstream/prompts/memory-success-note.md";
import usageTemplate from "../upstream/prompts/memory-usage.template.md";
import memorySchema from "../upstream/prompts/memory.schema.json";
import sessionSearchGuidance from "../upstream/prompts/session-search-guidance.md";
import readTruncated from "../upstream/prompts/session-search-read-truncated.template.md";
import sessionSearchSchema from "../upstream/prompts/session-search.schema.json";

const withoutFinalNewline = (text: string) => text.replace(/\n$/, "");

export const upstream: {
  defaultIdentity: string;
  memoryGuidance: string;
  blockTemplate: string;
  usageTemplate: string;
  blockSeparator: string;
  entryDelimiter: string;
  retryCapAfter: number;
  blockHeaders: typeof blockHeaders;
  limits: { memory: number; user: number };
  memorySchema: typeof memorySchema;
  sessionSearchSchema: typeof sessionSearchSchema;
  sessionSearchGuidance: string;
  sessionSearch: {
    discoveryDefaultLimit: number;
    maxLimit: number;
    scrollWindowDefault: number;
    scrollWindowMin: number;
    scrollWindowMax: number;
    excludeSessionIdsCap: number;
    discoverScanLimit: number;
    readMaxContent: number;
    readHead: number;
    readTail: number;
    readTruncated: string;
  };
  successMessages: typeof successMessages;
  successNote: string;
  errors: {
    memoryFull: string;
    batchOverBudget: string;
    batchSuffix: string;
    refuseEmpty: string;
    replaceRemoved: string;
    retryCap: string;
  };
  batchErrors: typeof batchErrors;
} = {
  defaultIdentity: withoutFinalNewline(defaultIdentity),
  memoryGuidance: [frameMemoryEnabled, skillsUnavailable, guidanceTail]
    .map(withoutFinalNewline)
    .join(""),
  blockTemplate: withoutFinalNewline(blockTemplate),
  usageTemplate: withoutFinalNewline(usageTemplate),
  blockSeparator: limits.memory.blockSeparator.value,
  entryDelimiter: limits.memory.entryDelimiter.value,
  retryCapAfter: limits.memory.maxConsolidationFailuresPerTurn.value,
  blockHeaders,
  limits: {
    memory: limits.memory.memoryCharLimit.value,
    user: limits.memory.userCharLimit.value,
  },
  memorySchema,
  sessionSearchSchema,
  sessionSearchGuidance: withoutFinalNewline(sessionSearchGuidance),
  sessionSearch: {
    discoveryDefaultLimit: limits.sessionSearch.discoveryDefaultLimit.value,
    maxLimit: limits.sessionSearch.maxLimit.value,
    scrollWindowDefault: limits.sessionSearch.scrollWindowDefault.value,
    scrollWindowMin: limits.sessionSearch.scrollWindowMin.value,
    scrollWindowMax: limits.sessionSearch.scrollWindowMax.value,
    excludeSessionIdsCap: limits.sessionSearch.excludeSessionIdsCap.value,
    discoverScanLimit: limits.sessionSearch.discoverScanLimit.value,
    readMaxContent: limits.sessionSearch.readMaxContent.value,
    readHead: limits.sessionSearch.readHead.value,
    readTail: limits.sessionSearch.readTail.value,
    readTruncated: withoutFinalNewline(readTruncated),
  },
  successMessages,
  successNote: withoutFinalNewline(successNote),
  errors: {
    memoryFull: withoutFinalNewline(memoryFull),
    batchOverBudget: withoutFinalNewline(batchOverBudget),
    batchSuffix: withoutFinalNewline(batchSuffix),
    refuseEmpty: withoutFinalNewline(refuseEmpty),
    replaceRemoved: withoutFinalNewline(replaceRemoved),
    retryCap: withoutFinalNewline(retryCap),
  },
  batchErrors,
};
