import { runHooks } from "./_utils/run-hooks.ts";
import { type SessionRecordStore } from "./_utils/session-record.ts";
import { type BoundPlugin } from "./create-session.ts";
import { type Logger } from "./define-plugin.ts";
import { fitBudget } from "./fit-budget.ts";

export const startSession = async (
  record: SessionRecordStore,
  bound: readonly BoundPlugin[],
  budget: number,
  log: Logger,
): Promise<string> => {
  const hooked = bound.filter(
    ({ plugin }) => plugin.hooks?.sessionStart !== undefined,
  );
  if (hooked.length === 0) return "";
  const stored = await record.read();
  if (stored.ok && stored.value.context !== undefined)
    return stored.value.context;
  const blocks = await runHooks(
    hooked,
    "sessionStart",
    log,
    async ({ plugin, ctx }) => (await plugin.hooks?.sessionStart?.(ctx)) ?? [],
  );
  const { context, dropped, cut } = fitBudget(blocks.flat(), budget);
  if (dropped.length > 0 || cut.length > 0)
    log.warn(
      `bettermemory: session-start context is over its budget of ${budget} characters. ${[
        ...(cut.length > 0 ? [`Cut to head and tail: ${cut.join(", ")}.`] : []),
        ...(dropped.length > 0 ? [`Dropped: ${dropped.join(", ")}.`] : []),
      ].join(" ")} Raise betterMemory({ budget }) or shorten those files.`,
    );
  if (!stored.ok) {
    log.error(
      `bettermemory: could not read the session record, so this context is not saved: ${stored.error.message}`,
      stored.error,
    );
    return context;
  }
  const saved = await record.update((current) =>
    current.context === undefined ? { ...current, context } : current,
  );
  if (!saved.ok) {
    log.warn(
      `bettermemory: could not save the session context: ${saved.error.message}`,
      saved.error,
    );
    return context;
  }
  return saved.value.context ?? context;
};
