import { userInfo } from "node:os";
import { join } from "node:path";

import { loadConfig } from "@bettermemory/plugin-kit/load-config";
import {
  BetterMemoryConfigError,
  betterMemory,
  fromThrowable,
  fs,
  type MemorySession,
  ok,
  type Result,
} from "@bettermemory/core";
import { openclaw } from "@bettermemory/core/openclaw";

import { type Dialect, dialects, type PluginEnv } from "./dialects.ts";
import { stderrLogger } from "./stderr-logger.ts";

export interface OpenedMemory {
  openSession(
    sessionId: string,
  ): Result<MemorySession, BetterMemoryConfigError>;
}

const asConfigError = (cause: unknown) =>
  cause instanceof BetterMemoryConfigError
    ? cause
    : new BetterMemoryConfigError(String(cause), { cause });

export const openMemory = async (
  dialect: Dialect,
  cwd: string | undefined,
  env: PluginEnv,
): Promise<Result<OpenedMemory, BetterMemoryConfigError>> => {
  const config = await loadConfig(
    [
      ...(cwd === undefined ? [] : [join(cwd, "bettermemory.config.ts")]),
      join(env.home, ".bettermemory", "config.ts"),
    ],
    { fsCache: join(env.home, ".bettermemory", ".plugin", "jiti-cache") },
  );
  if (!config.ok) return config;
  const { userId = userInfo().username, transcripts } = config.value;
  const { harness, transcriptSource } = dialects[dialect];
  const source = transcripts?.source ?? "harness";
  const memory = fromThrowable(
    () =>
      betterMemory({
        storage: config.value.storage ?? fs(join(env.home, ".bettermemory")),
        plugins: config.value.plugins ?? openclaw(),
        budget: config.value.budget ?? 10_000,
        transcripts: {
          source: source === "harness" ? transcriptSource(env, userId) : source,
          ...(transcripts?.index === undefined
            ? {}
            : { index: transcripts.index }),
        },
        ...(config.value.embed === undefined
          ? {}
          : { embed: config.value.embed }),
        logger: config.value.logger ?? stderrLogger,
      }),
    asConfigError,
  );
  if (!memory.ok) return memory;
  return ok({
    openSession: (sessionId) =>
      fromThrowable(
        () => memory.value.session({ sessionId, userId, harness }),
        asConfigError,
      ),
  });
};
