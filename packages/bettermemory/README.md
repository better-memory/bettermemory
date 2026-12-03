<p align="center">
  <a href="https://github.com/better-memory/bettermemory">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/better-memory/bettermemory/main/.github/assets/banner-dark.png">
      <img src="https://raw.githubusercontent.com/better-memory/bettermemory/main/.github/assets/banner-light.png" alt="bettermemory: memory for your agent. Runs inside your app. By Glen." width="800">
    </picture>
  </a>
</p>

<p align="center">
  <strong>OpenClaw's and Hermes's memory for any agent. Runs inside your app.</strong>
</p>

<p align="center">
  <a href="https://tryglen.com">Website</a>
  ·
  <a href="https://github.com/better-memory/bettermemory">GitHub</a>
  ·
  <a href="https://www.npmjs.com/package/@bettermemory/core">npm</a>
  ·
  <a href="https://github.com/better-memory/bettermemory/tree/main/examples">Examples</a>
</p>

<p align="center">
  <a href="https://github.com/better-memory/bettermemory/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-3f7a52" alt="MIT license"></a>
  <a href="https://github.com/better-memory/bettermemory/actions/workflows/ci.yml"><img src="https://github.com/better-memory/bettermemory/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://www.npmjs.com/package/@bettermemory/core"><img src="https://img.shields.io/npm/v/@bettermemory/core?color=3f7a52&label=npm" alt="npm version"></a>
</p>

## Why bettermemory

Before: your agent forgets everything when the session ends. After: it reads `SOUL.md`, `USER.md` and `MEMORY.md` at the start of every session, edits them with tools, keeps daily notes, and searches its memory and past sessions.

- **Nothing hosted.** No service, no API key, no account. It is a library, like Better Auth is for auth.
- **Your storage.** Files on disk by default. SQLite, Postgres, Drizzle or Prisma in one line.
- **Faithful presets.** `openclaw()` and `hermes()` use the upstream text itself: the same files, tool descriptions and limits, vendored from a pinned commit under their MIT licenses.
- **Mix and match.** A preset is a list of plugins. Take OpenClaw's `SOUL.md` and Hermes's session search, or use our basics, or write your own.
- **Six harnesses.** Vercel AI SDK, Claude Agent SDK, OpenAI Agents SDK, Claude Code, Codex and Pi.

## Quickstart

```bash
npm install @bettermemory/core ai @ai-sdk/openai
```

```ts
import { openai } from "@ai-sdk/openai";
import { ToolLoopAgent } from "ai";
import { betterMemory } from "@bettermemory/core";
import { withMemory } from "@bettermemory/core/ai-sdk";
import { openclaw } from "@bettermemory/core/openclaw";

// or hermes() from "@bettermemory/core/hermes"
const memory = betterMemory({ plugins: [openclaw()] });

// one withMemory per session: each run is a new one
const agent = new ToolLoopAgent({
  model: openai("gpt-5.5"),
  ...(await withMemory(memory, {
    sessionId: crypto.randomUUID(),
    userId: "alice",
  })),
});

const prompt = process.argv[2] ?? "Remember that I like green tea.";
const { text } = await agent.generate({ prompt });
console.log(text);
```

Try it: `node agent.ts` tells it something, then `node agent.ts "What do I like to drink?"` starts a new session that already knows.

Everything lives in `./.bettermemory/`, past messages included, so add it to `.gitignore`. On Vercel, Netlify or Lambda, pass `storage: postgres(...)` or `sqlite(...)`: local files do not last there.

> [!NOTE]
> bettermemory is not on npm yet, so the install line above works only after the first release. Until then, build it from a [clone](https://github.com/better-memory/bettermemory) (`pnpm install && pnpm build`) and install `packages/bettermemory` by path. It needs Node 22 or later, and AI SDK 7, `@anthropic-ai/claude-agent-sdk` 0.3.332 or `@openai/agents` 0.22 or later for the adapters.

## Harnesses

| Harness           | Entry point                                             | Setup                                           |
| ----------------- | ------------------------------------------------------- | ----------------------------------------------- |
| Vercel AI SDK     | `withMemory` from `@bettermemory/core/ai-sdk`           | [Vercel AI SDK](#vercel-ai-sdk)                 |
| Claude Agent SDK  | `withMemory` from `@bettermemory/core/claude-agent-sdk` | [Claude Agent SDK](#claude-agent-sdk)           |
| OpenAI Agents SDK | `withMemory` from `@bettermemory/core/openai-agents`    | [OpenAI Agents SDK](#openai-agents-sdk)         |
| Claude Code       | plugin in `packages/plugin-claude-codex`                | [Claude Code and Codex](#claude-code-and-codex) |
| Codex             | the same plugin, from a local marketplace               | [Claude Code and Codex](#claude-code-and-codex) |
| Pi                | `@bettermemory/plugin-pi`                               | [Pi](#pi)                                       |

Each SDK has a runnable example in [`examples/`](https://github.com/better-memory/bettermemory/tree/main/examples) that is also its end-to-end test. Make one `withMemory` per session.

### Vercel AI SDK

```ts
import { ToolLoopAgent } from "ai";
import { withMemory } from "@bettermemory/core/ai-sdk";

const agent = new ToolLoopAgent({
  model,
  ...(await withMemory(memory, {
    sessionId: "monday",
    userId: "alice",
    instructions: "You are a friendly assistant.",
  })),
});
const { text } = await agent.generate({ prompt: "I like green tea." });
```

You get `instructions`, `tools`, `prepareStep`, `onStart` and `onEnd`. With `generateText` or `streamText`, add a step limit (`stopWhen: isStepCount(5)`) so the model sees tool results. [Example](https://github.com/better-memory/bettermemory/tree/main/examples/ai-sdk)

### Claude Agent SDK

```ts
import { query } from "@anthropic-ai/claude-agent-sdk";
import { withMemory } from "@bettermemory/core/claude-agent-sdk";

for await (const message of query({
  prompt: "I like green tea.",
  options: await withMemory(memory, {
    sessionId: "monday",
    userId: "alice",
    append: "You are a friendly assistant.",
  }),
}))
  if (message.type === "result" && message.subtype === "success")
    console.log(message.result);
```

Memory tools run in an in-process MCP server as `mcp__bettermemory__<name>`. Pass your own `hooks`, `mcpServers` and `allowedTools` to `withMemory`, not to `query`, so they merge. [Example](https://github.com/better-memory/bettermemory/tree/main/examples/claude-agent-sdk)

### OpenAI Agents SDK

```ts
import { Agent, run } from "@openai/agents";
import { withMemory } from "@bettermemory/core/openai-agents";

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
const result = await run(agent, "I like green tea.");
await rememberRun(result);
```

**Call `rememberRun(result)` after every run**, or the turn is not saved and session search will not find it. For a streamed run, call it after `await result.completed`. [Example](https://github.com/better-memory/bettermemory/tree/main/examples/openai-agents)

### Claude Code and Codex

One plugin folder serves both. Build it from a [clone](https://github.com/better-memory/bettermemory), then:

```bash
claude --plugin-dir path/to/bettermemory/packages/plugin-claude-codex
```

Codex installs it from a local marketplace, and you trust its hooks once in `/hooks`. Steps in [`packages/plugin-claude-codex`](https://github.com/better-memory/bettermemory/tree/main/packages/plugin-claude-codex).

### Pi

```bash
pi install npm:@bettermemory/plugin-pi
```

This works after the first npm release; until then, build a clone and run `pi install path/to/bettermemory/packages/plugin-pi`. More in [`packages/plugin-pi`](https://github.com/better-memory/bettermemory/tree/main/packages/plugin-pi).

The CLI plugins need no config: they use `openclaw()`, keep memory in `~/.bettermemory/` and search the harness's own transcripts. A `bettermemory.config.ts` in the project changes plugins, storage and `userId`.

## Presets and plugins

| Preset       | Import                        | What you get                                                                                    |
| ------------ | ----------------------------- | ----------------------------------------------------------------------------------------------- |
| `openclaw()` | `@bettermemory/core/openclaw` | `SOUL.md`, `IDENTITY.md`, `USER.md`, `MEMORY.md`, daily notes, memory search and session search |
| `hermes()`   | `@bettermemory/core/hermes`   | `SOUL.md`, bounded `MEMORY.md` and `USER.md` entries, the `memory` tool and session search      |
| Basics       | `@bettermemory/core`          | `userProfile()`, `notes()`, `textSearch()` and `semanticSearch()`, for any agent                |

Pass plugins in `plugins: []`. Calling a preset (`openclaw()`, `hermes()`) gives all of its plugins. Plugins that do the same job share an id, and a later one replaces an earlier one, so you never end up with two `SOUL.md` files. Drop an existing `SOUL.md` or `MEMORY.md` into `.bettermemory/users/<userId>/` (or `.bettermemory/global/` when you pass no ids) and your agent picks it up as is.

```ts
import { betterMemory, textSearch } from "@bettermemory/core";
import { hermes } from "@bettermemory/core/hermes";
import { openclaw } from "@bettermemory/core/openclaw";

const memory = betterMemory({
  plugins: [
    openclaw.soulFile({ scope: "global" }), // one personality for everyone
    openclaw.memoryFile({ scope: "group" }), // MEMORY.md shared by a team
    openclaw.userFile(), // USER.md per user
    hermes.sessionSearch(), // Hermes's session search
    textSearch(),
  ],
});
```

**`openclaw.*`** from `@bettermemory/core/openclaw`. `openclaw()` is all of these.

| Plugin           | What it does                                                                              | Tools             |
| ---------------- | ----------------------------------------------------------------------------------------- | ----------------- |
| `soulFile`       | `SOUL.md`, the agent's personality, injected at session start                             | `update_soul`     |
| `identityFile`   | `IDENTITY.md`, the agent's name and vibe                                                  | `set_identity`    |
| `userFile`       | `USER.md`, about the user                                                                 | `update_user`     |
| `memoryFile`     | `MEMORY.md`, long-term memory (`inject`: `"always"`, `"private"`, `"never"`)              | `update_memory`   |
| `dailyNotes`     | `memory/YYYY-MM-DD.md`, today's and yesterday's notes at session start                    | `memory_append`   |
| `memoryGuidance` | OpenClaw's guidance on when to recall and save                                            |                   |
| `memoryGet`      | read a memory file or part of one                                                         | `memory_get`      |
| `memorySearch`   | search the memory files                                                                   | `memory_search`   |
| `sessionSearch`  | search past sessions (needs `transcripts`; `openclaw({ sessionSearch: false })` drops it) | `sessions_search` |

Session-start context defaults to a 10,000-character budget; upstream OpenClaw allows up to 60,000, so pass `betterMemory({ budget: 60_000 })` for upstream behaviour.

**`hermes.*`** from `@bettermemory/core/hermes`. `hermes()` is all of these.

| Plugin           | What it does                                                         | Tools            |
| ---------------- | -------------------------------------------------------------------- | ---------------- |
| `soulFile`       | `SOUL.md`, or Hermes's default identity when it is empty             |                  |
| `memoryFile`     | `MEMORY.md` as bounded `§` entries (2,200 characters), with "% full" |                  |
| `userFile`       | `USER.md` as bounded `§` entries (1,375 characters)                  |                  |
| `memoryTool`     | add, patch and remove entries in both files, in batches              | `memory`         |
| `memoryGuidance` | Hermes's memory guidance                                             |                  |
| `sessionSearch`  | search past sessions (needs `transcripts`)                           | `session_search` |

**Basics** from `@bettermemory/core`, for any agent.

| Plugin             | What it does                                              | Tools                 |
| ------------------ | --------------------------------------------------------- | --------------------- |
| `userProfile()`    | `USER_PROFILE.md`: the user's preferences and facts       | `update_user_profile` |
| `notes()`          | `NOTES.md`: decisions, project details, lessons           | `update_notes`        |
| `textSearch()`     | keyword search over past sessions, BM25 and typo tolerant | `text_search`         |
| `semanticSearch()` | search past sessions by meaning (needs `embed`)           | `semantic_search`     |

`update_user_profile` and `update_notes` take `action`: `"replace_all"` rewrites the file with `text`, and `"replace"` swaps `old_text` for `text`, as OpenClaw's `update_*` tools do.

A missing requirement throws at startup with the fix, so nothing is silently turned off.

## Scope: who sees what

Every plugin has a `scope`, and the default is `user`, presets included. Memory never leaks between people unless you say so.

| Scope    | Path                | Use it for                    |
| -------- | ------------------- | ----------------------------- |
| `user`   | `users/<userId>/`   | one person's memory (default) |
| `group`  | `groups/<groupId>/` | a team or workspace           |
| `global` | `global/`           | the whole agent               |

Each session passes the ids it has: `withMemory(memory, { sessionId, userId, groupId })`. A personal agent can pass no ids, and then everything lives in `global/`. If a plugin's scope needs an id the session does not have, it throws instead of sharing.

Set `visibility: "shared"` for a group chat. Private files, like OpenClaw's `MEMORY.md` and Hermes's entries, then stay out of the context.

`hermes.*` plugins take no options yet, so they always use `user` scope.

## Transcripts

Session search needs past sessions. `transcripts` has two settings:

- `source`: where transcripts are read from. `"bettermemory"` records each turn into your storage (for the SDKs, which store nothing), and it is what you get when you omit `transcripts` and a plugin needs them. The CLI plugins read the harness's own files. You can also pass your own source over your app's table. `transcripts: false` turns them off.
- `index`: `"fulltext"` (the default), `{ fulltext: true, vector: true }` with an `embed` function, or `false`. The index holds search terms keyed by message id, never a second copy of the text.

## Storage

```ts
import Database from "better-sqlite3";
import { betterMemory } from "@bettermemory/core";
import { openclaw } from "@bettermemory/core/openclaw";
import { sqlite } from "@bettermemory/core/sqlite";

const memory = betterMemory({
  storage: sqlite(new Database("memory.db")),
  plugins: [openclaw()],
});
```

| Backend         | Import                                                                      | Notes                                                                       |
| --------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| files (default) | `fs("./.bettermemory")` from `@bettermemory/core`                           | or pass a path string                                                       |
| inMemory        | `inMemory()` from `@bettermemory/core`                                      | tests and demos                                                             |
| SQLite          | `sqlite(db)` from `@bettermemory/core/sqlite`                               | `better-sqlite3` or `node:sqlite`; FTS5 BM25, migrates itself               |
| Postgres        | `await postgres(client)` from `@bettermemory/core/postgres`                 | any client with `query(sql, params)`; uses BM25 and pgvector when installed |
| Drizzle         | `await drizzleStorage(db, { dialect })` from `@bettermemory/core/drizzle`   | `npx @bettermemory/core generate --orm drizzle` writes the tables           |
| Prisma          | `await prismaStorage(prisma, { dialect })` from `@bettermemory/core/prisma` | `npx @bettermemory/core generate --orm prisma` writes the models            |

`npx @bettermemory/core migrate` applies the SQL for `sqlite()` and `postgres()` ahead of time, for the `storage` that `bettermemory.config.ts` default-exports (or `--config <path>`). With no `storage` on a serverless runtime, bettermemory throws, because local files do not last there.

**Budget.** Session-start context fits in 10,000 characters by default (Claude Code's hook limit). Lower-priority context blocks are cut or dropped first. Change it with `betterMemory({ budget })`.

## Write your own plugin

A plugin has tools and hooks (`sessionStart`, `turnStart`, `turnEnd`); `sessionStart` returns context blocks. Core gives it files already scoped to the session, so it never builds a `users/<id>/` path.

```ts
import { definePlugin, ok } from "@bettermemory/core";
import { z } from "zod";

export const todos = () =>
  definePlugin<{ add_todo: { text: string } }>({
    id: "todos",
    scope: "user",
    hooks: {
      sessionStart: async (ctx) => {
        const stored = await ctx.files.read("TODO.md");
        const text = stored.ok ? (stored.value?.text ?? "") : "";
        return text === "" ? [] : [{ id: "todos", text: `## Todos\n${text}` }];
      },
    },
    tools: {
      add_todo: {
        description: "Add a todo the user wants to remember.",
        input: z.object({ text: z.string() }),
        execute: async ({ text }, ctx) => {
          const stored = await ctx.files.read("TODO.md");
          const current = stored.ok ? (stored.value?.text ?? "") : "";
          const written = await ctx.files.write(
            "TODO.md",
            `${current}- ${text}\n`,
          );
          return written.ok ? ok(`Added: ${text}`) : written;
        },
      },
    },
  });
```

Tool inputs take any [Standard Schema](https://standardschema.dev) that converts to JSON Schema (zod 4 does). Tools return a `Result`: `ok(text)` or an error the model reads.

## Test your own storage or adapter

`@bettermemory/core/testing` exports the conformance suites every built-in backend and adapter passes. Run them with vitest.

```ts
import { testStorage } from "@bettermemory/core/testing";

testStorage("my storage", () => myStorage());
```

`testAdapter(name, runTurn)` drives your adapter through a turn against a mock model and checks that context, tools and the saved turn all arrive.

## Status

v0, and not published to npm yet: install from a clone until the first release (see the [Quickstart](#quickstart)). The API can still change. Not in yet, on purpose for v1:

- Background work that needs an LLM call: OpenClaw's "dreaming", Hermes's review, session summaries.
- Context compaction.
- Skills. Harnesses support them natively now.
- Python, a hosted service, a dashboard, telemetry. These are not planned.

The `turnEnd` hook is there so these can arrive later as plugins.

## Contributing

See [CONTRIBUTING.md](https://github.com/better-memory/bettermemory/blob/main/CONTRIBUTING.md). No API key is needed to build or run the tests.

## License

MIT. The presets carry text from [OpenClaw](https://github.com/openclaw/openclaw) (MIT, OpenClaw Foundation) and [Hermes Agent](https://github.com/NousResearch/hermes-agent) (MIT, Nous Research), pinned to a commit with each license under `packages/bettermemory/src/presets/<name>/upstream/`.

---

<p align="center">
  <a href="https://tryglen.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/better-memory/bettermemory/main/.github/assets/glen-logo-dark.png">
      <img src="https://raw.githubusercontent.com/better-memory/bettermemory/main/.github/assets/glen-logo-light.png" alt="Glen" height="40">
    </picture>
  </a>
</p>

<p align="center">
  Made by <a href="https://tryglen.com">Glen</a>.
</p>
