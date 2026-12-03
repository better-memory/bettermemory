import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { runCli } from "../../cli/run-cli.ts";
import { type StorageError } from "../../core/result/errors.ts";
import { ok, type Result } from "../../core/result/result.ts";

const cacheFolder = fileURLToPath(
  new URL("../../../node_modules/.cache/", import.meta.url),
);

export const generateOrmProject = async (
  args: string[],
  files: Record<string, string> = {},
): Promise<Result<string, Error | StorageError>> => {
  await mkdir(cacheFolder, { recursive: true });
  const folder = await mkdtemp(join(cacheFolder, "bettermemory-generate-"));
  await Promise.all(
    Object.entries(files).map(([name, text]) =>
      writeFile(join(folder, name), text),
    ),
  );
  const generated = await runCli(["generate", ...args], folder);
  if (!generated.ok) return generated;
  return ok(folder);
};
