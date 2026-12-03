# bettermemory for Claude Code and Codex

One plugin folder that both Claude Code and Codex load. It gives the agent memory that lives in your own storage: memory files injected at session start, and tools to read, search and change them.

It is two parts of one prebuilt command, `dist/bettermemory.mjs`:

- **Hooks** (`hooks/hooks.json`): `bettermemory hook session-start|prompt|stop`. Session start injects the memory context, prompt adds any per-turn context, stop ends the turn.
- **An MCP server** (`.mcp.json`): `bettermemory mcp`, with the memory tools (`update_memory`, `memory_search`, `sessions_search`, ...).

The command picks the harness from the environment: Codex sets `PLUGIN_ROOT`, Claude Code does not. Pass `--dialect claude|codex` to choose it yourself.

## Install

Build it first (`pnpm build` in this repo puts the bundle in `dist/`).

**Claude Code**

```sh
claude --plugin-dir path/to/packages/plugin-claude-codex
```

Or add it to a marketplace and run `claude plugin install bettermemory@<marketplace>`.

**Codex**

Codex installs plugins from a marketplace. Put this folder at `plugins/bettermemory` inside a folder that has a `.claude-plugin/marketplace.json`:

```json
{
  "name": "bettermemory-local",
  "owner": { "name": "you" },
  "plugins": [{ "name": "bettermemory", "source": "./plugins/bettermemory" }]
}
```

```sh
codex plugin marketplace add path/to/that-folder
codex plugin add bettermemory@bettermemory-local
```

### Codex: trust the hooks

Codex runs a plugin's hooks only after you trust them. Until then the memory tools work, but nothing is injected at session start. In the interactive CLI, open `/hooks` and trust the three bettermemory hooks. For `codex exec`, pass `--dangerously-bypass-hook-trust`.

If your Codex version does not run plugin hooks, add them to `~/.codex/hooks.json` yourself (and trust them the same way):

```json
{
  "hooks": {
    "SessionStart": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node /path/to/plugin-claude-codex/dist/bettermemory.mjs hook session-start --dialect codex"
          }
        ]
      }
    ],
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node /path/to/plugin-claude-codex/dist/bettermemory.mjs hook prompt --dialect codex"
          }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node /path/to/plugin-claude-codex/dist/bettermemory.mjs hook stop --dialect codex"
          }
        ]
      }
    ]
  }
}
```

The plugin has no root `plugin.json` (the Agent Plugins manifest) on purpose: in Codex 0.171, a plugin with one does not run its `hooks/hooks.json`.

## Configure

With no config it uses the OpenClaw preset, keeps memory in `~/.bettermemory/` (one per machine, shared by every project), reads past sessions from the harness's own transcripts, and fits session-start context in 10,000 characters (the hook limit). Memory belongs to your OS user name.

To change that, default-export a config from `bettermemory.config.ts` in the project, or from `~/.bettermemory/config.ts` for every project. The project file wins.

```ts
import { notes, userProfile } from "@bettermemory/core";

export default {
  userId: "ada",
  storage: "/srv/bettermemory",
  plugins: [userProfile(), notes()],
  transcripts: { source: "harness", index: "fulltext" },
};
```

Fields: `userId`, `storage`, `plugins`, `budget`, `transcripts` (`source`: `"harness"`, `"bettermemory"`, `false` or a transcript source; `index`: `false`, `"fulltext"` or `{ fulltext: true, vector: true }`) and `embed`. The file is loaded with jiti, which caches the compiled file under `~/.bettermemory/.plugin/jiti-cache/`. Imports resolve from the project's `node_modules`.

## Transcripts

bettermemory does not copy transcripts. It reads the harness's files, read-only:

- Claude Code: `~/.claude/projects/*/<session>.jsonl` (or `$CLAUDE_CONFIG_DIR`). Message ids are Claude Code's own uuids.
- Codex: `~/.codex/sessions/**/rollout-*-<session>.jsonl` (or `$CODEX_HOME`). Codex says this format is not stable, so message ids are hashes of the session, position and text.

## How the tools know the session

The MCP server does not get the session id from either harness. The session-start hook writes it to `~/.bettermemory/.plugin/sessions/`, keyed by the project folder, and the server reads it on each tool call. Codex gives the server no project folder, so there it uses the latest Codex session. Without the hooks, the server uses an id of its own, and in Codex it also puts the memory context in its MCP `instructions`.
