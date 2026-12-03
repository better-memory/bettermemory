import { type BoundPlugin } from "../create-session.ts";
import { type Logger } from "../define-plugin.ts";
import { fromPromise } from "../result/result.ts";

export const runHooks = async <T>(
  bound: readonly BoundPlugin[],
  hook: "sessionStart" | "turnStart" | "turnEnd",
  log: Logger,
  run: (entry: BoundPlugin) => T | Promise<T>,
): Promise<T[]> => {
  const settled = await Promise.all(
    bound.map(async (entry) => ({
      id: entry.plugin.id,
      result: await fromPromise(
        Promise.resolve().then(() => run(entry)),
        (cause) => cause,
      ),
    })),
  );
  return settled.flatMap(({ id, result }) => {
    if (result.ok) return [result.value];
    log.error(
      `bettermemory: the ${hook} hook of plugin "${id}" threw, so it was skipped.`,
      result.error,
    );
    return [];
  });
};
