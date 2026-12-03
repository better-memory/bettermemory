# Contributing to bettermemory

Thanks for helping. This page is for people.

## Setup

You need Node 22 and pnpm (the version is pinned in `package.json`; `corepack enable` picks it up).

```bash
git clone https://github.com/better-memory/bettermemory
cd bettermemory
pnpm install
pnpm build
```

No service, API key or account is needed to build or run the tests. Tests that talk to a model use a mock model.

On a fresh Ubuntu 24.04 machine (any cloud VM, or `docker run -it ubuntu:24.04`), `bash scripts/golden-setup.sh` does all of this and more: it installs Node, pnpm and the pinned `claude`, `codex` and `pi` from `e2e/harness-versions.json`, builds, installs the plugins into each CLI and runs the full suite, the same way CI does.

## Commands

| Command               | What it does                                                                          |
| --------------------- | ------------------------------------------------------------------------------------- |
| `pnpm check`          | Build, lint and typecheck everything.                                                 |
| `pnpm test`           | Run the unit, conformance and fidelity tests.                                         |
| `pnpm test:diff`      | Run only the tests your diff can reach. Use it while you work.                        |
| `pnpm build`          | Build every package.                                                                  |
| `pnpm lint:fix`       | Apply the lint fixes that can be automated.                                           |
| `pnpm format`         | Format with Prettier.                                                                 |
| `pnpm knip`           | Find unused files, exports and dependencies. Remove what it reports.                  |
| `RUN_E2E=1 pnpm test` | Also run the e2e tests: real harnesses, mock model. Needs `claude`, `codex` and `pi`. |

Run `pnpm check` and `pnpm test:diff` before you push (in a fork, sync your `main` first, since `test:diff` compares against it). CI runs the full suite on every PR, forks included, with no secrets: the e2e tests with the pinned harnesses and the Postgres suites in Docker too.

## Adding things

Storage backends and adapters prove themselves with the conformance suites `testStorage` and `testAdapter`, exported from `@bettermemory/core/testing`. Call the suite from your backend's or adapter's test file; don't write your own copy of its checks.

## Pull requests

- **Tests that assert outcomes.** Add or update tests for what you changed. They check what a user would see (the file written, the context injected, the tool result), not which internal function ran. Fake only the model API, never our own modules.
- **A short description.** A sentence or two on what changed and why, and how you checked it.
- **One concern per PR.** An unrelated fix gets its own PR. Before adding a public API, open an issue with the snippet a user would write.
- **Add a changeset** when the change affects a published package (see below). If you're unsure, a maintainer will add one.

## Code rules, briefly

Lint enforces most of these, and its messages say what to do instead.

- One value export per file, and the file is named after it.
- Errors are values: return a `Result`, don't throw or `try`. Throwing is only for the edges (config errors at startup, adapters handing errors to their SDK).
- Plugins never import an SDK or `node:*`. Adapters never import plugins.
- Scope comes from the session. A plugin never builds a `users/<id>/` path itself.
- Don't break the public API, stored files or the hook protocol without a major changeset.
- Error messages say what is wrong and what to do. No em dashes in code.
- Use the canonical names below (plugin, adapter, harness, session, turn, scope, ...).

## Canonical names

One word per concept, everywhere: code, docs, tool descriptions, errors, tests. `no-vague-name` has the banned synonyms, so lint catches them.

| Use                                      | For                                                                                                     | Never                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| **memory**                               | the whole system bettermemory gives an agent                                                            |                                                          |
| **plugin**                               | a unit you add to `plugins: []`                                                                         | piece, module, feature, extension (except Pi's own term) |
| **preset**                               | a named bundle of plugins copying an upstream agent                                                     | profile, template                                        |
| **upstream**                             | the agent a preset copies (OpenClaw, Hermes)                                                            | source agent, original                                   |
| **adapter**                              | code that attaches a session to one harness                                                             | integration, connector, driver                           |
| **harness**                              | the agent runtime: an SDK or a CLI (AI SDK, Claude Code, ...)                                           | provider, framework, platform, host                      |
| **session**                              | one conversation with an id                                                                             | conversation, chat, thread                               |
| **turn**                                 | one user message and everything until the agent finishes                                                | step, round, exchange                                    |
| **scope**                                | the level a plugin's data lives at: `user`, `group`, `global`                                           | namespace, tenant, visibility                            |
| **userId / groupId / sessionId**         | the ids a session carries                                                                               | uid, ownerId, conversationId                             |
| **visibility**                           | `private` or `shared` chat                                                                              | scope (that's taken)                                     |
| **file**                                 | a stored text document addressed by a path                                                              | document, doc, blob, record                              |
| **session record**                       | core's JSON file of a session's saved context and plugin state, at `<scope>/_sessions/<sessionId>.json` | session file, session doc                                |
| **context**                              | text injected into the agent (`sessionStart` → context blocks)                                          | prompt, instructions, prelude, preamble, injection       |
| **context block**                        | one plugin's piece of context, with an id and priority                                                  | section, chunk                                           |
| **budget**                               | the character limit for session-start context                                                           | limit, cap, max                                          |
| **tool / tool call / tool result**       | as in every SDK                                                                                         | function, action, command                                |
| **hook**                                 | `sessionStart`, `turnStart`, `turnEnd`, and nothing else                                                | event, callback, listener, handler                       |
| **transcript**                           | a session's messages                                                                                    | history, log, conversation                               |
| **message**                              | one entry in a transcript                                                                               | turn (that's taken), event                               |
| **transcript source / transcript store** | readable / writable place transcripts live                                                              | provider, backend                                        |
| **storage**                              | the configured backend set (files, index, transcripts)                                                  | db, persistence, driver                                  |
| **index**                                | search data: terms and vectors keyed by id                                                              | search store, vector store, cache                        |
| **inMemory**                             | the storage backend that lives in process memory                                                        | memory (that's the whole system)                         |
| **hit**                                  | one search result (id + score)                                                                          | match, result, item                                      |
| **embed / embedding**                    | the bring-your-own function / its output                                                                | vectorize, encoding                                      |
| **entry**                                | a `§` entry in Hermes's bounded files only                                                              | item, fact, memory                                       |

## Changesets

We version and publish with [Changesets](https://github.com/changesets/changesets). If your PR changes a published package, run:

```bash
pnpm changeset
```

Pick the packages, choose the bump (patch for fixes, minor for new features, major for anything that breaks the public API, the plugin hook protocol or stored files), and write one or two plain sentences a user will read in the changelog. Commit the generated file with your PR. Docs-only and test-only PRs don't need one.

## Code of conduct

Be kind and assume good intent. Harassment or abuse of any kind is not tolerated, and maintainers may remove comments, PRs or contributors that break this.

## License

By contributing, you agree that your contributions are licensed under the MIT License, the same as the rest of the project.
