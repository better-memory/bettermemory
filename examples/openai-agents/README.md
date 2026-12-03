# bettermemory with the OpenAI Agents SDK

An `Agent` with OpenClaw's memory. Session 1 saves a fact to `MEMORY.md` with `update_memory`; session 2 starts with that fact in its instructions; session 3 finds what was said in session 1 with `sessions_search`.

```ts
import { Agent, run } from "@openai/agents";
import { betterMemory, fs } from "@bettermemory/core";
import { withMemory } from "@bettermemory/core/openai-agents";
import { openclaw } from "@bettermemory/core/openclaw";

const memory = betterMemory({
  storage: fs("./.bettermemory"),
  transcripts: { source: "bettermemory" },
  plugins: [openclaw()],
});

const { rememberRun, ...agentMemory } = await withMemory(memory, {
  sessionId: "monday",
  userId: "alice",
  instructions: "You are a friendly assistant.",
});
const agent = new Agent({
  name: "Assistant",
  model: "gpt-5.5",
  ...agentMemory,
});
const result = await run(agent, "Remember that I like green tea.");
await rememberRun(result);
```

**Call `rememberRun(result)` after every run, or the turn isn't saved** and `sessions_search` won't find it. For a streamed run, call it after `await result.completed`.

`withMemory` returns `instructions` (yours, then the memory context) and `tools` (one function tool per memory tool) to spread into the `Agent`, plus `rememberRun`, which records the run's new user messages and new items as the turn. Make one agent per session.

Memory lives in `./.bettermemory/`: `users/alice/MEMORY.md` and the other OpenClaw files, plus the transcripts `sessions_search` reads. Swap `openclaw()` for the basics (`userProfile()`, `notes()`, `textSearch()`) or your own plugins, and `fs()` for a database backend in production.

## Run it

Needs Node 22.18+ (it runs `src/agent.ts` with Node's built-in type stripping).

```bash
pnpm install && pnpm build   # from the repo root
OPENAI_API_KEY=... pnpm --filter @bettermemory/example-openai-agents start
```

`OPENAI_BASE_URL` overrides the endpoint. With a non-OpenAI endpoint, also set `OPENAI_AGENTS_DISABLE_TRACING=1` (or call `setTracingDisabled(true)`), or the SDK sends traces to OpenAI with that endpoint's key. The e2e test (`agent.e2e.test.ts`, run with `RUN_E2E=1 pnpm test`) points `OPENAI_BASE_URL` at the mock model, turns tracing off, and runs the three sessions once with the OpenClaw preset and once with the basics.
