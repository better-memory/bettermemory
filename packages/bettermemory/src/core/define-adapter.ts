import { type BetterMemory } from "./better-memory.ts";
import { type MemorySession, type SessionOptions } from "./create-session.ts";

export type AdapterSessionOptions = Omit<SessionOptions, "harness">;

export interface AdapterDefinition<Options, Output> {
  harness: string;
  attach(session: MemorySession, options: Options): Output | Promise<Output>;
}

export type Adapter<Options, Output> = (
  memory: BetterMemory,
  options: AdapterSessionOptions & Options,
) => Promise<Output>;

export const defineAdapter =
  <Options, Output>(
    adapter: AdapterDefinition<Options, Output>,
  ): Adapter<Options, Output> =>
  async (memory, options) => {
    const { sessionId, userId, groupId, visibility } = options;
    return adapter.attach(
      memory.session({
        sessionId,
        userId,
        groupId,
        visibility,
        harness: adapter.harness,
      }),
      options,
    );
  };
