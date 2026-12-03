import { accessSync, constants, mkdirSync } from "node:fs";
import { resolve } from "node:path";

import { BetterMemoryConfigError } from "../core/result/errors.ts";
import { err, fromThrowable, ok, type Result } from "../core/result/result.ts";
import { createFileTranscripts } from "../transcripts/file-transcripts/create-file-transcripts.ts";
import { type TranscriptStore } from "../transcripts/transcript-source.ts";
import { createFileIndex } from "./file-index/create-file-index.ts";
import { type FileStore } from "./file-store.ts";
import { fs } from "./fs/create-fs-storage.ts";
import { type IndexStore } from "./index-store.ts";

export interface Storage {
  files: FileStore;
  index?: IndexStore | undefined;
  transcripts?: TranscriptStore | undefined;
}

export type StorageConfig = string | FileStore | Storage;

export interface ResolvedStorage {
  files: FileStore;
  index: IndexStore;
  transcripts: TranscriptStore;
}

const defaultRoot = "./.bettermemory";
const serverlessVariables = [
  "VERCEL",
  "AWS_LAMBDA_FUNCTION_NAME",
  "NETLIFY",
  "CF_PAGES",
];

export const resolveStorage = (
  config: StorageConfig | undefined,
): Result<ResolvedStorage, BetterMemoryConfigError> => {
  if (config === undefined) {
    const serverless = serverlessVariables.find(
      // oxlint-disable-next-line node/no-process-env -- detecting a serverless runtime is the reason to read the environment
      (name) => (process.env[name] ?? "") !== "",
    );
    if (serverless !== undefined)
      return err(
        new BetterMemoryConfigError(
          `bettermemory has no storage set and this looks like a serverless runtime (${serverless} is set), where local files don't last. Set a database storage: betterMemory({ storage: sqlite(db) }) or postgres(client).`,
        ),
      );
    const writable = fromThrowable(
      () => {
        mkdirSync(resolve(defaultRoot), { recursive: true });
        accessSync(resolve(defaultRoot), constants.W_OK);
      },
      (cause) => cause,
    );
    if (!writable.ok)
      return err(
        new BetterMemoryConfigError(
          `bettermemory has no storage set and cannot write to ${resolve(defaultRoot)}. Set a database storage: betterMemory({ storage: sqlite(db) }) or postgres(client).`,
        ),
      );
  }
  const storage =
    config === undefined || typeof config === "string"
      ? fs(config ?? defaultRoot)
      : "files" in config
        ? config
        : { files: config };
  return ok({
    files: storage.files,
    index: storage.index ?? createFileIndex(storage.files),
    transcripts: storage.transcripts ?? createFileTranscripts(storage.files),
  });
};
