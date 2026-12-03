# OpenClaw upstream (vendored)

|               |                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------ |
| Repository    | https://github.com/openclaw/openclaw                                                                         |
| Commit        | `d3af9806fa78bc8e3f559126a818db766f936943` (main, committed 2026-11-28T21:14:02Z)                            |
| Release label | 2026.11.11 (npm `latest`); see "Release vs commit" below                                                     |
| License       | MIT, `Copyright (c) 2026 OpenClaw Foundation` (full text in `LICENSE`, fetched from `LICENSE` at the commit) |
| Fetched       | 2026-11-28                                                                                                   |

`GH:` below means `https://github.com/openclaw/openclaw/blob/d3af9806fa78bc8e3f559126a818db766f936943/`.

## Conventions

- Every file under `templates/` and `LICENSE` is a byte-for-byte copy of the upstream file.
- Every `prompts/*.md` file is the upstream string followed by exactly one `\n`. To get the
  upstream string, strip one trailing newline. Leading and trailing whitespace inside the
  string is significant (`truncation-marker.md` and `daily-notes-file-truncated-marker.md`
  start with a newline).
- Strings built with TypeScript template literals keep upstream's own `${...}` placeholder
  expressions, copied exactly as they appear in the source. Each placeholder is listed below.
- JSON schemas (`*.schema.json`) are the upstream object literals converted to JSON with no
  changes to keys or values.
- `scripts/vendor/openclaw.py` writes `LICENSE`, `templates/` and `prompts/` from an OpenClaw
  checkout at the commit: it copies files byte for byte and parses each prompt string out of
  the TypeScript source. Rerun it on a bump:
  `python3 -I scripts/vendor/openclaw.py <openclaw-checkout> packages/bettermemory/src/presets/openclaw/upstream`.
  `limits.json` is collected by hand; each value names the upstream line it was read from.
- `openclaw.test.ts` checks that every line of the session-start context, the tool
  descriptions and the parameter descriptions is an upstream line (placeholders filled), one
  of the listed bettermemory sentences, or an AGENTS.md line with a tool name added.

## Release vs commit

- `package.json` at this commit says `"version": "2026.11.10"`. The commit is on `main`, not on
  the `v2026.11.11` tag; GitHub's compare shows the two have diverged.
- At tag `v2026.11.11` these vendored sources are byte-identical to the commit: the four
  templates, `system-prompt-context-files.ts`, `embedded-agent-helpers/bootstrap.ts`,
  `bootstrap-budget.ts` and `startup-context.ts`.
- These two files differ between the tag and the commit:
  `extensions/memory-core/src/memory-tool-contract.ts` and
  `src/agents/tool-description-presets.ts`. Everything here follows the **commit**.
- Consequence: a copy of the `## Memory Recall` section or the `memory_search`/`memory_get`
  descriptions taken from the **tag** does not match this commit. At this commit:
  - `## Memory Recall` is a single short guidance line (`prompts/memory-recall.md`).
  - The tag's lines "Session hits are search snippets only…", "Session search line numbers
    are not history offsets…" and "Report recall as partial…" are **not** in the Memory Recall
    section. Similar wording now lives in the tool descriptions
    (`memory-session-recall-guidance.md`, `memory-search-corpus-outcome-guidance.md`).
  - Citations: the section adds the citations line only when citations are `off`.
  - Both tool descriptions now end with the session-recall guidance, the corpus-outcome
    guidance and the citations line.

## Templates (`templates/`)

Source: `GH:docs/reference/templates/<name>`. OpenClaw seeds workspaces from these files. The
loader (`GH:src/agents/workspace-template-load.ts`, `loadWorkspaceTemplate`) strips the YAML
frontmatter block and leading whitespace, and keeps the rest, including the trailing
`## Related` links. The copies here keep the frontmatter, so they are exact files. Strip it the
same way the loader does when seeding.

| File                    | Source URL                                                                                                                                                                        | bettermemory use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `templates/AGENTS.md`   | `GH:docs/reference/templates/AGENTS.md`                                                                                                                                           | Full template. Only `## Memory` and its subsections (`### USER.md - Durable User Directives`, `### MEMORY.md - Durable Facts and Decisions`, `### Write It Down`, `### Memory Maintenance`), plus the memory lines in `## Session Startup` and `## Automations`, feed `memoryGuidance` and the write-tool descriptions. Spec decision: memory text stays verbatim except that "edit the file" references name bettermemory's tools. Non-memory sections (Red Lines, Group Chats, Tools, Automations, etc.) are left out. |
| `templates/SOUL.md`     | `GH:docs/reference/templates/SOUL.md`                                                                                                                                             | `soulFile` seed text; its "_This file is yours to evolve…_" and "If you change this file, tell the user" lines feed `update_soul`'s description.                                                                                                                                                                                                                                                                                                                                                                         |
| `templates/IDENTITY.md` | `GH:docs/reference/templates/IDENTITY.md`                                                                                                                                         | `identityFile` seed text; the field list and parse notes feed `set_identity`.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `templates/USER.md`     | `GH:docs/reference/templates/USER.md`                                                                                                                                             | `userFile` (OpenClaw) seed text; the directive rules feed its write tool's description.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `MEMORY.md`             | **No template exists at this commit.** `docs/reference/templates/` holds AGENTS, BOOT, BOOTSTRAP, HEARTBEAT, IDENTITY, SOUL, TOOLS, USER (plus `*.dev.md` variants and `roles/`). | `memoryFile` (OpenClaw) has no seed text; its rules come from AGENTS.md `### MEMORY.md - Durable Facts and Decisions`.                                                                                                                                                                                                                                                                                                                                                                                                   |

## Prompts (`prompts/`)

### Project Context (`GH:src/agents/system-prompt-context-files.ts`, `GH:src/agents/system-prompt.ts`)

| File                              | Source                                   | Notes / placeholders                                                                                                                                                                                                                                                                                    | bettermemory use        |
| --------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `framing-soul.md`                 | `system-prompt-context-files.ts#L79`     | Emitted only when SOUL.md is injected. Framing order is SOUL, MEMORY, USER (object order, L78-L88).                                                                                                                                                                                                     | `soulFile` framing.     |
| `framing-memory.md`               | `system-prompt-context-files.ts#L80-L81` | Only when MEMORY.md is injected.                                                                                                                                                                                                                                                                        | `memoryFile` framing.   |
| `framing-user.md`                 | `system-prompt-context-files.ts#L82-L83` | Only when USER.md is injected.                                                                                                                                                                                                                                                                          | `userFile` framing.     |
| `project-context-file-heading.md` | `system-prompt-context-files.ts#L94`     | `${file.path}` = the file's path (upstream uses the absolute workspace path). Each file renders as `## ${file.path}`, `""`, content, `""`. File order (`CONTEXT_FILE_ORDER`, L7-L15): agents 10, soul 20, identity 30, user 40, tools 50, bootstrap 60, memory 70; others after, by basename then path. | Per-file block heading. |

### Truncation (`GH:src/agents/embedded-agent-helpers/bootstrap.ts`, `GH:src/agents/bootstrap-budget.ts`)

| File                   | Source                                      | Placeholders                                                                                                                                                                                                                                                                                                       | bettermemory use                                         |
| ---------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| `truncation-marker.md` | `bootstrap.ts#L214-L220` (`markerTemplate`) | Array `["", "[...]", "…(...)…", ""]` joined with `"\n"`, so the marker starts and ends with a newline. `${fileName}` = file name; `${headChars}`/`${tailChars}` = kept head/tail chars; `${trimmed.length}` = original length after `trimEnd()`. Rendered as head + marker + tail, joined with `"\n"` (L225-L228). | Per-file truncation at the session-start budget (75/25). |

### Daily notes prelude (`GH:src/auto-reply/reply/startup-context.ts`)

| File                                   | Source                                                    | Placeholders                                                                                                                                                                                                                                                                                                                                                                                                                                 | bettermemory use                    |
| -------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `daily-notes-prelude.md`               | `startup-context.ts#L245-L253`                            | The five header lines plus the trailing `""`. Upstream joins header lines and blocks with `"\n"`, so the string ends with `\n` and the first block follows directly.                                                                                                                                                                                                                                                                         | `dailyNotes` session-start prelude. |
| `daily-notes-block.md`                 | `startup-context.ts#L70-L79` (`formatStartupMemoryBlock`) | Lines joined with `"\n"`. `${sanitizeStartupMemoryLabel(relativePath)}` = the relative path (e.g. `memory/2026-11-28.md`) with `\r\n\t` runs turned into a space, `[`/`]` turned into `_`, other chars outside `[A-Za-z0-9._/\- ]` turned into `_`, then trimmed (L62-L68). The content line is upstream's expression `content.replaceAll("```", "\\`\\`\\`")`: every triple backtick in the note becomes three backslash-escaped backticks. | One block per daily note.           |
| `daily-notes-file-truncated-marker.md` | `startup-context.ts#L59`                                  | Appended after a note trimmed to `maxFileChars`: `` `${truncateUtf16Safe(trimmed, maxChars)}\n...[truncated]...` ``.                                                                                                                                                                                                                                                                                                                         | Per-note cap.                       |

### Memory tools and recall guidance (`GH:extensions/memory-core/src/memory-tool-contract.ts`)

| File                                       | Source                                                                                     | Placeholders                                                                                                                                                                                                                                                                                                                                                                                                                | bettermemory use                                    |
| ------------------------------------------ | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `memory-recall.md`                         | `#L161-L169` (`buildMemoryPromptSection`, memory_search available)                         | Upstream lines: `"## Memory Recall"`, guidance, (citations-off line only when citations are off), `""`. The section is built only if `memory_search` or `memory_get` is available.                                                                                                                                                                                                                                          | `memoryGuidance` (OpenClaw).                        |
| `memory-citations-on.md`                   | `#L100-L104` (any other mode)                                                              | Appended to both tool descriptions by default. Not added to Memory Recall.                                                                                                                                                                                                                                                                                                                                                  | Default citations line.                             |
| `memory-search.description.md`             | `#L132-L133`                                                                               | `${search}` = `${files}` plus `", indexed session transcripts"` when sessions are a search source (L66-L71). `${SESSION_RECALL_GUIDANCE}` = `memory-session-recall-guidance.md`. `${SEARCH_CORPUS_OUTCOME_GUIDANCE}` = `memory-search-corpus-outcome-guidance.md`. `${describeMemoryCitations(citationsMode)}` = `memory-citations-on.md` or `memory-citations-off.md`. Backticks are literal (escaped `` \` `` in source). | `memory_search` description. Label "Memory Search". |
| `memory-get.description.md`                | `#L140-L141`                                                                               | `${files}` = `memory-search-sources.md`, plus `", configured extra paths"` when extra paths exist (L60-L65). `${GET_READ_OUTCOME_GUIDANCE}` = `memory-get-read-outcome-guidance.md`; the others as above.                                                                                                                                                                                                                   | `memory_get` description. Label "Memory Get".       |
| `memory-search-sources.md`                 | `#L61`                                                                                     | Base value of `${files}`.                                                                                                                                                                                                                                                                                                                                                                                                   | Placeholder value.                                  |
| `memory-session-recall-guidance.md`        | `#L98-L99` (`SESSION_RECALL_GUIDANCE`)                                                     |                                                                                                                                                                                                                                                                                                                                                                                                                             | Placeholder value.                                  |
| `memory-search-corpus-outcome-guidance.md` | `#L96-L97` (`SEARCH_CORPUS_OUTCOME_GUIDANCE`)                                              |                                                                                                                                                                                                                                                                                                                                                                                                                             | Placeholder value.                                  |
| `memory-get-read-outcome-guidance.md`      | `#L105-L106` (`GET_READ_OUTCOME_GUIDANCE`)                                                 |                                                                                                                                                                                                                                                                                                                                                                                                                             | Placeholder value.                                  |
| `memory-search.schema.json`                | `#L27-L37` (`MemorySearchSchema`)                                                          | `prepareArguments` (L112-L131) also accepts the aliases `min_score`→`minScore`, `max_results`→`maxResults`, `limit`→`maxResults` (precedence: `maxResults` > `max_results` > `limit`).                                                                                                                                                                                                                                      | `memory_search` input schema.                       |
| `memory-get.schema.json`                   | `#L39-L49` (`MemoryGetSchema`)                                                             |                                                                                                                                                                                                                                                                                                                                                                                                                             | `memory_get` input schema.                          |
| `memory-get-continuation-notice.md`        | `GH:packages/memory-host-sdk/src/host/read-file-shared.ts#L21` (`buildContinuationNotice`) | `${params.nextFrom}` = the line to continue from. Appended after `\n\n` when more lines remain.                                                                                                                                                                                                                                                                                                                             | `memory_get` continuation.                          |
| `memory-get-continuation-notice-budget.md` | `GH:packages/memory-host-sdk/src/host/read-file-shared.ts#L22`                             | Used instead when a single line overflows `maxChars`.                                                                                                                                                                                                                                                                                                                                                                       | `memory_get` continuation.                          |

### Session tools (`GH:src/agents/tool-description-presets.ts`, `GH:src/agents/tools/`)

| File                                       | Source                                                                 | Placeholders                                                                                                                           | bettermemory use                                                                                |
| ------------------------------------------ | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `sessions-search.description.md`           | `tool-description-presets.ts#L104-L111` (`describeSessionsSearchTool`) | Two strings joined with `" "`. When a Control UI link base is configured, `session-link-rule.md` is appended (also joined with `" "`). | `sessions_search` description. Label "Sessions Search" (`sessions-search-tool.ts#L204-L207`).   |
| `sessions-history.description.md`          | `tool-description-presets.ts#L93-L102` (`describeSessionsHistoryTool`) | Four strings joined with `" "`, plus the optional link rule.                                                                           | `sessions_history` description. Label "Session History" (`sessions-history-tool.ts#L359-L362`). |
| `sessions-search.param-descriptions.json`  | `sessions-search-tool.ts#L89-L101`                                     | `${SESSIONS_SEARCH_MAX_LIMIT}` = 25, `${SESSIONS_SEARCH_DEFAULT_LIMIT}` = 10.                                                          | Param descriptions.                                                                             |
| `sessions-history.param-descriptions.json` | `sessions-history-tool.ts#L54-L71`                                     |                                                                                                                                        | Param descriptions.                                                                             |

**Not vendored as JSON:** the `sessions_search` and `sessions_history` input schemas. They are
TypeBox compositions (`requesterProfileSchema`, `optionalPositiveIntegerSchema`,
`ChatHistoryParamsSchema` from other modules) and the full JSON Schema cannot be produced
without resolving those. The model-facing parameter descriptions declared in the tool files are
vendored as `*.param-descriptions.json`. `sessions_search` params: `user`, `query` (minLength 1,
maxLength 4096), `sessionKey` (optional string), `limit` (max 25). `sessions_history` params:
`user`, `sessionKey`, `limit`, `offset`, `pendingBefore`, `messageId`, `sessionId`,
`includeTools` (optional boolean).

## Limits (`limits.json`)

Every value carries its source URL with line anchor. Sources: `bootstrap-limits.ts`,
`embedded-agent-helpers/bootstrap.ts`, `startup-context.ts`, `src/agents/memory-search.ts`,
`src/agents/tools/sessions-search-tool.ts`,
`packages/memory-host-sdk/src/host/read-file-shared.ts`.

## Not found at this commit, or ambiguous

- **MEMORY.md template:** none (see table above).
- **Release label:** the pinned commit's `package.json` says 2026.11.10, and the commit is not
  the `v2026.11.11` tag (see "Release vs commit").
- **Memory Recall / tool descriptions:** these differ from the research report, which quoted
  the tag. The commit text is vendored here.
- **Chunk tokens/overlap** (400/80) are hard-coded in `memory-search.ts#L290`. Hybrid weights
  and MMR/decay constants (L163-L170) are hard-coded too. None are exposed as config at this
  commit.
- **Seeded template text vs file:** upstream strips frontmatter when seeding. The doc-only
  lines that remain in the templates ("Want a sharper version? See …", "Save this file at the
  workspace root as …", `## Related` links) are part of what OpenClaw seeds. The research
  report omitted them.

## Differences from upstream

Wording is never changed. These are the places bettermemory behaves or assembles text
differently, and why.

- **Storage and paths.** Files live in bettermemory's scoped file store (`users/<id>/SOUL.md`
  by default), not a workspace folder. The `## ${file.path}` heading shows the file name
  (`SOUL.md`), not an absolute workspace path.
- **Project Context assembly.** There is no `# Project Context` / `Loaded project context:`
  header and no `## Workspace Files (injected)` header. Each framing line sits directly above
  its own file block instead of being grouped under the header. Block order follows upstream
  through priorities: AGENTS.md memory rules (100), SOUL (90), IDENTITY (80), USER (70),
  MEMORY (60), Memory Recall (40), daily notes (30).
- **AGENTS.md.** Not injected whole. `memoryGuidance` injects only `## Session Startup` and
  `## Memory` (with its subsections). Non-memory sections (Red Lines, External vs Internal,
  Existing Solutions Preflight, First Run, Session Ownership, Group Chats, Tools,
  Automations, Make It Yours, Related) are left out, including the memory line in
  Automations, which depends on scheduled automations.
- **Tool names in AGENTS.md text.** Five lines that tell the agent to read or edit files name
  our tools instead: "Read startup files again (`memory_get`) only when:"; "holds raw logs; add
  to it with `memory_append`." (was "create `memory/` if needed."); "Read (`memory_get`), edit,
  and update (`update_memory`) it freely…"; "Before writing memory files, read them first
  (`memory_get`)."; "…update the daily note (`memory_append`) or relevant file (`update_user`,
  `update_memory`)." The tool descriptions that quote these lines (`update_memory`,
  `memory_append`) use the same rewritten wording.
- **Write tools.** Upstream edits these files with its generic read/edit/write tools. We add
  one tool per file: `update_soul`, `update_user`, `update_memory` (replace a passage or
  rewrite the file), `set_identity` (rewrite IDENTITY.md) and `memory_append` (append-only to
  today's note). Each description starts with bettermemory's own sentence saying what the tool
  does (two for `set_identity` and `memory_append`), followed by upstream's own lines about
  that file (SOUL.md template, IDENTITY.md form and parse note, AGENTS.md `### USER.md` /
  `### MEMORY.md` sections, AGENTS.md daily-note lines). Every parameter description of these
  write tools is bettermemory's own (`file-edit-input.ts`, `identity-file.ts`,
  `daily-notes.ts`).
- **Missing files.** Upstream seeds templates into the workspace on creation. We inject the
  template (frontmatter stripped as `loadWorkspaceTemplate` does) when the file is missing and
  write nothing until a tool writes. MEMORY.md has no template, so nothing is injected until it
  exists.
- **MEMORY.md visibility.** Upstream loads it in the main session only and asks the model to
  keep it out of shared contexts. `memoryFile` takes `inject: "always" | "private" | "never"`;
  the default `"private"` injects it only when the session's visibility is `private`. In a
  `shared` session `memory_get` returns `not_found` for MEMORY.md and `memory_search` leaves its
  passages out, whatever `inject` says. `update_memory` still writes it, as upstream's edit
  tools do.
- **Truncation budgets.** Per-file caps (20,000 chars; USER.md 4,000) and the 75/25 head/tail
  marker match upstream. The compact marker is never needed at these caps. The 60,000-char
  total bootstrap budget, `minFileBudgetChars` and the `## Bootstrap Context Notice` are not
  applied; bettermemory's session-start budget fits blocks instead.
- **Daily notes.** Today and yesterday are computed in UTC (upstream uses local dates plus UTC
  today). Slugged notes (`memory/<date>-*.md`) and `maxFileBytes` are not read or applied. The
  total cap (2,800) and its overflow marker are not applied: two notes at the 1,200-char cap
  stay under it. The prelude is injected at every session start rather than only on `/new` or
  `/reset`.
- **memory_get.** Reads only MEMORY.md, USER.md and `memory/**/*.md` from the scoped store.
  `corpus=wiki` returns `not_found` (no compiled-wiki supplements); there are no extra paths,
  so `${files}` is the base value. The citations line is always the "on" variant. Read errors
  return upstream's `status: "error"` JSON shape.
- **memory_search.** Searches MEMORY.md, USER.md and `memory/**/*.md` in the plugin's scope
  through the storage index, not OpenClaw's SQLite database. `${search}` is the base value
  (session transcripts are not a memory_search source, so `", indexed session transcripts"` is
  never added), and the citations line is the "on" variant. Differences in behavior:
  - Passages are line-based, 400 tokens with an 80-token overlap, counted as 4 characters per
    token (1,600 and 320 characters), as upstream's `markdown-chunks.ts` counts. Upstream also
    splits a line longer than a passage and weights CJK characters; we do neither, so one very
    long line is one passage. Heading-only passages are not merged into the next one.
  - Keyword search is the storage index's BM25 over any query term. Upstream asks for all terms
    first and retries with any term only when that finds nothing.
  - Keyword scores are divided by the best keyword score, so the best keyword hit scores 1.
    With an `embed` function (and a storage index with vector search) the score is
    `0.7 * cosine + 0.3 * keyword`, over `maxResults * 4` candidates from each, as upstream.
    `minScore` (default 0.35, clamped to 0..1) and `maxResults` (default 6) apply as upstream.
  - No temporal decay, importance weighting or MMR re-ranking.
  - Files are indexed at the end of every turn and before every search. Unchanged files are
    skipped by etag, kept in `_index/memory-search.json` in the plugin's scope. A file whose
    embedding fails is indexed for keyword search and embedded again on the next sync. That
    record lives in the file store, not the index: if the index is emptied while the files
    stay (a new index backend, a dropped collection), delete `_index/memory-search.json` to
    index every file again.
  - Results are JSON `{ results, mode }`; each result has `path`, `startLine`, `endLine`,
    `score`, `snippet` (cut to `snippetMaxChars`, 700, without splitting a character),
    `source: "memory"` and `citation` (`path#Lstart-Lend`).
  - `corpus=wiki` returns no results; `corpus=sessions` returns `disabled: true` with a warning
    pointing at `sessions_search`.
- **sessions_search.** Searches the session's transcript source in the plugin's scope (by
  default the user's own sessions), through the transcript index when there is one, or by
  reading every transcript when the index is off. Its input schema is written with zod from
  the vendored parameter descriptions and limits: the requester-profile `user` parameter is
  left out, and `sessionKey` filters the search to that session id before `limit` is applied.
  Tool messages are dropped after the limit, so fewer results than asked for can come back. Results
  are JSON `{ results }` with `sessionKey` (the session id), `sessionId`, `messageId`, `role`,
  `timestamp` and a snippet of at most 300 characters around the first query term.
  `maxBytes` is not applied: 25 snippets of 300 characters stay under it.
- **sessions_history** is not built: plugins can search transcripts but not read a session's
  messages yet. Both descriptions already say what to do when history is unavailable.
- **Transcript source.** `openclaw()` includes `sessionSearch`, so when `transcripts` is
  omitted `betterMemory()` records transcripts itself (`source: "bettermemory"`). With
  `transcripts: false` it throws at startup, naming both fixes. `openclaw({ sessionSearch:
false })` leaves it out.
- **Vendored but unused:** `sessions-history.description.md` and
  `sessions-history.param-descriptions.json`, kept for `sessions_history`. Upstream text for
  features we don't build (the Project Context and workspace headers, the personal USER.md
  overlay, the AGENTS.md truncation special case, the compact marker, the missing-file
  marker, the bootstrap notice, the daily-notes overflow marker, the citations-off and
  get-only variants, the project memory write instruction, the session link rule) is not
  vendored; the script leaves it out.
