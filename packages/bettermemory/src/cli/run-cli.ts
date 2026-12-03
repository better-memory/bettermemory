import { resolve } from "node:path";
import { parseArgs } from "node:util";

import {
  type BetterMemoryConfigError,
  InvalidInputError,
  type StorageError,
} from "../core/result/errors.ts";
import { err, fromThrowable, ok, type Result } from "../core/result/result.ts";
import { runGenerate } from "./generate/run-generate.ts";
import { loadConfigStorage } from "./load-config-storage.ts";

const usage = `Usage: bettermemory <command> [options]

Commands:
  migrate              Apply bettermemory's SQL migrations to the sqlite() or postgres() storage in your config
  generate             Write bettermemory's tables into your Drizzle or Prisma schema, plus the SQL your ORM does not model

Options:
  -c, --config <path>  The config file for migrate (default: bettermemory.config.ts)
      --dry-run        Print the SQL that migrate would run, and run nothing
      --orm <orm>      For generate: drizzle or prisma
      --dialect <name> For generate: pg or sqlite (drizzle), postgresql or sqlite (prisma; default: your schema's provider)
      --out <path>     For generate: the schema file (default: bettermemory-schema.ts for drizzle, prisma/schema.prisma for prisma)
  -h, --help           Show this help`;

export const runCli = async (
  args: string[],
  cwd: string,
): Promise<
  Result<string, InvalidInputError | BetterMemoryConfigError | StorageError>
> => {
  const parsed = fromThrowable(
    () =>
      parseArgs({
        args,
        allowPositionals: true,
        options: {
          config: { type: "string", short: "c" },
          "dry-run": { type: "boolean" },
          orm: { type: "string" },
          dialect: { type: "string" },
          out: { type: "string" },
          help: { type: "boolean", short: "h" },
        },
      }),
    (cause) => new InvalidInputError(`${String(cause)}\n\n${usage}`),
  );
  if (!parsed.ok) return parsed;
  const { values, positionals } = parsed.value;
  if (values.help === true || positionals.length === 0) return ok(usage);
  if (positionals.join(" ") === "generate") return runGenerate(values, cwd);
  if (positionals.join(" ") !== "migrate")
    return err(
      new InvalidInputError(
        `Unknown command "${positionals.join(" ")}".\n\n${usage}`,
      ),
    );
  const storage = await loadConfigStorage(
    resolve(cwd, values.config ?? "bettermemory.config.ts"),
  );
  if (!storage.ok) return storage;
  const dryRun = values["dry-run"] === true;
  const plan = await storage.value.migrate({ dryRun });
  if (!plan.ok) return plan;
  const { pending, statements } = plan.value;
  if (pending.length === 0)
    return ok("The database is up to date. There is nothing to migrate.");
  const names = pending
    .map(({ version, name }) => `${version} ${name}`)
    .join(", ");
  return ok(
    dryRun
      ? `-- ${pending.length} pending migration(s): ${names}\n${statements.map((statement) => `${statement};`).join("\n")}`
      : `Applied ${pending.length} migration(s): ${names}.`,
  );
};
