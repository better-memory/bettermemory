import { stat } from "node:fs/promises";

import {
  BetterMemoryConfigError,
  type EmbedFn,
  err,
  fromPromise,
  type Logger,
  ok,
  type Plugin,
  type Result,
  type StorageConfig,
  type TranscriptsConfig,
} from "@bettermemory/core";
import { z } from "zod";

const isObject = (value: unknown) =>
  typeof value === "object" && value !== null;

const configSchema = z.object({
  userId: z.string().min(1).optional(),
  storage: z
    .custom<StorageConfig>(
      (value) => typeof value === "string" || isObject(value),
      "must be a folder path or a storage backend",
    )
    .optional(),
  plugins: z
    .array(
      z.custom<Plugin | readonly Plugin[]>(
        isObject,
        "must be a plugin or a preset",
      ),
    )
    .optional(),
  budget: z.number().int().positive().optional(),
  transcripts: z
    .object({
      source: z.union([
        z.literal(["harness", "bettermemory", false]),
        z.custom<Exclude<TranscriptsConfig["source"], string | false>>(
          isObject,
          'must be "harness", "bettermemory", false or a transcript source',
        ),
      ]),
      index: z
        .custom<TranscriptsConfig["index"]>(
          (value) => value === false || value === "fulltext" || isObject(value),
          'must be false, "fulltext" or { fulltext: true, vector: true }',
        )
        .optional(),
    })
    .optional(),
  embed: z
    .custom<EmbedFn>(
      (value) => typeof value === "function",
      "must be a function",
    )
    .optional(),
  logger: z.custom<Logger>(isObject, "must be a logger").optional(),
});

export type PluginConfig = z.infer<typeof configSchema>;

const loaded = new Map<string, { mtimeMs: number; config: PluginConfig }>();

export const loadConfig = async (
  paths: string[],
  { fsCache }: { fsCache: string | false },
): Promise<Result<PluginConfig, BetterMemoryConfigError>> => {
  const found = await Promise.all(
    paths.map(async (path) => {
      const file = await fromPromise(stat(path), () => undefined);
      return file.ok ? { path, mtimeMs: file.value.mtimeMs } : undefined;
    }),
  );
  const file = found.find((candidate) => candidate !== undefined);
  if (file === undefined) return ok({});
  const cached = loaded.get(file.path);
  if (cached?.mtimeMs === file.mtimeMs) return ok(cached.config);
  const { createJiti } = await import("jiti");
  const imported = await fromPromise(
    createJiti(import.meta.url, { moduleCache: false, fsCache }).import(
      file.path,
      { default: true },
    ),
    (cause) =>
      new BetterMemoryConfigError(
        `Could not load ${file.path}: ${String(cause)}`,
        { cause },
      ),
  );
  if (!imported.ok) return imported;
  const parsed = configSchema.safeParse(imported.value);
  if (!parsed.success)
    return err(
      new BetterMemoryConfigError(
        `${file.path} must default-export a bettermemory config:\n${z.prettifyError(parsed.error)}`,
      ),
    );
  loaded.set(file.path, { mtimeMs: file.mtimeMs, config: parsed.data });
  return ok(parsed.data);
};
