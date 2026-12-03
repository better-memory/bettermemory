# bettermemory with the Claude Agent SDK

A Claude Agent SDK `query` with OpenClaw's memory. Session 1 saves a fact to `MEMORY.md` with `update_memory`; session 2 starts with that fact in its system prompt; session 3 finds what was said in session 1 with `sessions_search`.

```ts
import { query } from "@anthropic-ai/claude-agent-sdk";
import { betterMemory, fs } from "@bettermemory/core";
import { withMemory } from "@bettermemory/core/claude-agent-sdk";
import { openclaw } from "@bettermemory/core/openclaw";

const memory = betterMemory({
  storage: fs("./.bettermemory"),
  transcripts: { source: "bettermemory" },
  plugins: [openclaw()],
});

for await (const message of query({
  prompt: "Remember that I like green tea.",
  options: {
    ...(await withMemory(memory, {
      sessionId: "monday",
      userId: "alice",
      append: "You are a friendly assistant.",
    })),
  },
}))
  if (message.type === "result" && message.subtype === "success")
    console.log(message.result);
```

`withMemory` returns options to spread into `query`:

- `systemPrompt`: the `claude_code` preset with your `append`, then the memory context.
- `mcpServers.bettermemory`: an in-process MCP server with one tool per memory tool. Claude sees them as `mcp__bettermemory__<name>`.
- `allowedTools`: yours plus `mcp__bettermemory__*`, so memory tools run without a permission prompt.
- `hooks`: `UserPromptSubmit` adds any per-turn memory context; it, `PostToolUse`, `PostToolUseFailure` and `Stop` collect the turn's messages (your prompt, MCP tool results, the final reply) and hand them to memory when the turn ends.

Make one `withMemory` per session. Pass your own `hooks`, `mcpServers` and `allowedTools` to `withMemory`, not to `query`: it merges them with memory's (hooks per event), where setting them after the spread would replace ours.

Memory lives in `./.bettermemory/`: `users/alice/MEMORY.md` and the other OpenClaw files, plus the transcripts `sessions_search` reads. Swap `openclaw()` for the basics (`userProfile()`, `notes()`, `textSearch()`) or your own plugins, and `fs()` for a database backend in production.

## Run it

Needs Node 22.18+ (it runs `src/agent.ts` with Node's built-in type stripping).

```bash
pnpm install && pnpm build   # from the repo root
ANTHROPIC_API_KEY=... pnpm --filter @bettermemory/example-claude-agent-sdk start
```

The SDK runs the Claude Code binary it bundles and passes it your environment, so `ANTHROPIC_BASE_URL` and `ANTHROPIC_AUTH_TOKEN` work too. The e2e test (`agent.e2e.test.ts`, run with `RUN_E2E=1 pnpm test`) points them at the mock model, gives Claude Code a temp `HOME` and `CLAUDE_CONFIG_DIR`, and runs the three sessions once with the OpenClaw preset and once with the basics.
