# bettermemory with the Vercel AI SDK

A `ToolLoopAgent` with OpenClaw's memory. Session 1 saves a fact to `MEMORY.md` with `update_memory`; session 2 starts with that fact in its instructions; session 3 finds what was said in session 1 with `sessions_search`.

```ts
import { createOpenAI } from "@ai-sdk/openai";
import { ToolLoopAgent } from "ai";
import { betterMemory, fs } from "@bettermemory/core";
import { withMemory } from "@bettermemory/core/ai-sdk";
import { openclaw } from "@bettermemory/core/openclaw";

const memory = betterMemory({
  storage: fs("./.bettermemory"),
  transcripts: { source: "bettermemory" },
  plugins: [openclaw()],
});

const agent = new ToolLoopAgent({
  model: createOpenAI()("gpt-5.5"),
  ...(await withMemory(memory, {
    sessionId: "monday",
    userId: "alice",
    instructions: "You are a friendly assistant.",
  })),
});
const { text } = await agent.generate({
  prompt: "Remember that I like green tea.",
});
```

`withMemory` returns `instructions` (yours, then the memory context), `tools` (one AI SDK tool per memory tool), `prepareStep` (adds any per-turn memory context) and the `onStart` and `onEnd` callbacks that record the turn. Make one agent per session. Pass your own `onEnd` to `agent.generate({ prompt, onEnd })`, where it runs alongside ours; one in the agent settings replaces ours.

The same object works with `generateText` and `streamText`, but they stop after one step by default, before the model sees the tool result. Give them a step limit: `generateText({ model, stopWhen: isStepCount(5), ...memorySettings, prompt })`.

Memory lives in `./.bettermemory/`: `users/alice/MEMORY.md` and the other OpenClaw files, plus the transcripts `sessions_search` reads. Swap `openclaw()` for the basics (`userProfile()`, `notes()`, `textSearch()`) or your own plugins, and `fs()` for a database backend in production.

## Run it

Needs Node 22.18+ (it runs `src/agent.ts` with Node's built-in type stripping).

```bash
pnpm install && pnpm build   # from the repo root
OPENAI_API_KEY=... pnpm --filter @bettermemory/example-ai-sdk start
```

`OPENAI_BASE_URL` overrides the endpoint. The e2e test (`agent.e2e.test.ts`, run with `RUN_E2E=1 pnpm test`) points it at the mock model and runs the three sessions once with the OpenClaw preset and once with the basics.
