import { join } from "node:path";

import { type TranscriptSource } from "@bettermemory/core";

import { claudeCodeTranscripts } from "../transcripts/claude-code-transcripts.ts";
import { codexTranscripts } from "../transcripts/codex-transcripts.ts";

export interface PluginEnv {
  home: string;
  vars: Readonly<Record<string, string | undefined>>;
}

interface DialectSpec {
  harness: string;
  transcriptSource(env: PluginEnv, userId: string): TranscriptSource;
  mcpInstructions: "context" | "pointer";
}

export const dialects = {
  claude: {
    harness: "claude-code",
    transcriptSource: ({ home, vars }, userId) =>
      claudeCodeTranscripts(
        vars["CLAUDE_CONFIG_DIR"] ?? join(home, ".claude"),
        userId,
      ),
    mcpInstructions: "pointer",
  },
  codex: {
    harness: "codex",
    transcriptSource: ({ home, vars }, userId) =>
      codexTranscripts(vars["CODEX_HOME"] ?? join(home, ".codex"), userId),
    mcpInstructions: "context",
  },
} satisfies Record<string, DialectSpec>;

export type Dialect = keyof typeof dialects;
