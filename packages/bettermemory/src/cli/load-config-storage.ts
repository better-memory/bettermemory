import { access } from "node:fs/promises";

import { createJiti } from "jiti";
import { z } from "zod";

import { BetterMemoryConfigError } from "../core/result/errors.ts";
import { err, fromPromise, ok, type Result } from "../core/result/result.ts";
import { type Migrate } from "../storage/create-migrator.ts";

const configSchema = z.object({
  default: z.object({
    storage: z.object({
      migrate: z.custom<Migrate>((migrate) => typeof migrate === "function"),
    }),
  }),
});

export const loadConfigStorage = async (
  path: string,
): Promise<Result<{ migrate: Migrate }, BetterMemoryConfigError>> => {
  const found = await fromPromise(
    access(path),
    () =>
      new BetterMemoryConfigError(
        `There is no config at ${path}. Create bettermemory.config.ts with \`export default { storage: sqlite(db) }\`, or pass --config <path>.`,
      ),
  );
  if (!found.ok) return found;
  const loaded = await fromPromise(
    createJiti(import.meta.url).import(path),
    (cause) =>
      new BetterMemoryConfigError(`Could not load ${path}: ${String(cause)}`, {
        cause,
      }),
  );
  if (!loaded.ok) return loaded;
  const parsed = configSchema.safeParse(loaded.value);
  if (!parsed.success)
    return err(
      new BetterMemoryConfigError(
        `${path} has no storage to migrate. Its default export must be a config with a SQL storage: \`export default { storage: sqlite(db) }\` or \`{ storage: await postgres(client) }\`. fs() and inMemory() storage need no migrations, and drizzleStorage() or prismaStorage() tables are migrated with your ORM (see bettermemory generate).`,
      ),
    );
  return ok(parsed.data.default.storage);
};
