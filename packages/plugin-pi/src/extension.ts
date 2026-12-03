import { stat } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import { join } from "node:path";

import { contentText } from "@bettermemory/plugin-kit/content-text";
import { loadConfig } from "@bettermemory/plugin-kit/load-config";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  betterMemory,
  fromPromise,
  type MemorySession,
} from "@bettermemory/core";
import { openclaw } from "@bettermemory/core/openclaw";
import { Type } from "typebox";

import { piTranscripts } from "./pi-transcripts.ts";

export type { PluginConfig as PiMemoryConfig } from "@bettermemory/plugin-kit/load-config";

const extension = (pi: ExtensionAPI): void => {
  const active: { session?: MemorySession; prompt?: string | undefined } = {};

  pi.on("session_start", async (_event, ctx) => {
    const configPath = join(ctx.cwd, "bettermemory.config.ts");
    const trusted = ctx.isProjectTrusted();
    if (!trusted && (await fromPromise(stat(configPath), () => undefined)).ok)
      ctx.ui.notify(
        "bettermemory: trust this project to load bettermemory.config.ts. Until then it uses the defaults.",
        "warning",
      );
    const loaded = await loadConfig(trusted ? [configPath] : [], {
      fsCache: false,
    });
    if (!loaded.ok)
      // oxlint-disable-next-line bettermemory/no-throw -- Pi reports a throwing handler to the user; that is how this adapter hands it a config error
      throw loaded.error;
    const config = loaded.value;
    const userId = config.userId ?? userInfo().username;
    const transcripts = config.transcripts ?? { source: "harness" };
    const memory = betterMemory({
      storage: config.storage ?? join(homedir(), ".bettermemory"),
      plugins: config.plugins ?? [openclaw()],
      transcripts: {
        source:
          transcripts.source === "harness"
            ? piTranscripts(ctx.sessionManager.getSessionDir(), userId)
            : transcripts.source,
        ...(transcripts.index === undefined
          ? {}
          : { index: transcripts.index }),
      },
      ...(config.budget === undefined ? {} : { budget: config.budget }),
      ...(config.embed === undefined ? {} : { embed: config.embed }),
      ...(config.logger === undefined ? {} : { logger: config.logger }),
    });
    const session = memory.session({
      sessionId: ctx.sessionManager.getSessionId(),
      userId,
      harness: "pi",
    });
    active.session = session;
    for (const tool of session.tools)
      pi.registerTool({
        name: tool.name,
        label: tool.name,
        description: tool.description,
        parameters: Type.Unsafe(tool.inputSchema),
        execute: async (_toolCallId, params) => {
          const result = await session.callTool(tool.name, params);
          return {
            content: [{ type: "text", text: result.text }],
            details: undefined,
            isError: result.isError,
          };
        },
      });
  });

  pi.on("before_agent_start", async (event) => {
    const { session } = active;
    if (session === undefined) return;
    active.prompt = event.messageType === "user" ? event.prompt : undefined;
    const [context, turnContext] = await Promise.all([
      session.sessionStart(),
      active.prompt === undefined
        ? ""
        : session.turnStart({ text: active.prompt }),
    ]);
    if (context !== "")
      event.systemPromptOptions.sections["bettermemory"] = context;
    if (turnContext !== "")
      event.systemPromptOptions.sections["bettermemory-turn"] = turnContext;
  });

  pi.on("turn_end", async (event) => {
    const prompt = active.prompt;
    active.prompt = undefined;
    const messages = [
      ...(prompt === undefined
        ? []
        : [{ role: "user" as const, text: prompt }]),
      ...(event.message.role === "assistant"
        ? [
            {
              id: event.messageEntryId,
              role: "assistant" as const,
              text: contentText(event.message.content),
            },
          ]
        : []),
      ...event.toolResults.map((result, at) => {
        const id = event.toolResultEntryIds[at];
        return {
          ...(id === undefined ? {} : { id }),
          role: "tool" as const,
          text: contentText(result.content),
        };
      }),
    ];
    await active.session?.turnEnd({ messages });
  });
};

export default extension;
