# Hermes Agent upstream (vendored)

|            |                                                                                                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository | https://github.com/NousResearch/hermes-agent                                                                                                                                      |
| Commit     | `eab11c6728408f6cc62c1db921f1718793eb9b8f` (main, committed 2026-11-28T21:13:07Z)                                                                                                 |
| Release    | None. `pyproject.toml` says `version = "0.0.0"`. The latest GitHub release before this commit is `v0.23.5` (published 2026-11-28T03:20:13Z); the commit is a later `main` commit. |
| License    | MIT, `Copyright (c) 2025 Nous Research` (full text in `LICENSE`, fetched from `LICENSE` at the commit)                                                                            |
| Fetched    | 2026-11-28                                                                                                                                                                        |

`GH:` below means `https://github.com/NousResearch/hermes-agent/blob/eab11c6728408f6cc62c1db921f1718793eb9b8f/`.

## Conventions

- `LICENSE` is a byte-for-byte copy.
- Every `prompts/*.md` file is the upstream string followed by exactly one `\n`. To get the
  upstream string, strip one trailing newline. Leading and trailing whitespace inside the
  string is significant. For example, every file in `memory-guidance.parts/` except `tail.md`
  ends with a space, and `memory-error-batch-suffix.md` starts with a space.
- Python f-strings are vendored as templates. Literal text is exact, and each interpolation is
  written `{<upstream expression>[:<format spec>]}`, copied from the source. `:,` is Python's
  thousands separator (e.g. `2,200`). Each placeholder is explained below.
- JSON files are the upstream dict literals, evaluated with `ast.literal_eval` and dumped as
  JSON. Keys, values and order are unchanged.
- Every file in `prompts/` and `LICENSE` is written by `scripts/vendor/hermes.py`, which fetches
  the pinned commit and extracts each string with Python's `ast`. Rerun it with
  `python3 -I scripts/vendor/hermes.py` (Python 3.12+); a bump changes `COMMIT` in the script.
  It writes only the files bettermemory uses.
- `limits.json` is written by hand; each value carries the source line it was read from.

## Prompts (`prompts/`)

### Memory tool (`GH:tools/memory_tool.py`)

| File                              | Source                                                | Notes / placeholders                                                                                                                                                                                                                                  | bettermemory use                                       |
| --------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `memory.schema.json`              | `tools/memory_tool.py#L373-L438` (`MEMORY_SCHEMA`)    | Current batch schema: `target` + `operations[]` of `{action: add\|patch\|remove, content?, old_text?}`. The handler also accepts the unadvertised legacy flat shape (`action`/`content`/`old_text`/`new_text` at the top level; `compat_args`, L478). | Hermes `memory` tool schema and description, verbatim. |
| `memory-error-replace-removed.md` | `tools/memory_tool.py#L168-L170` (`_REPLACE_REMOVED`) | Returned for the removed `replace` action.                                                                                                                                                                                                            | Error string.                                          |

### Memory store responses (`GH:tools/memory_tool_store.py`)

| File                                | Source                                                                                                                                                                               | Placeholders                                                                                                                                                                                                                                                                                                            | bettermemory use                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `memory-block-headers.json`         | `#L23-L24` (`MEMORY_BLOCK_HEADERS`)                                                                                                                                                  | Titles for the `memory` and `user` blocks.                                                                                                                                                                                                                                                                              | Block titles.                                |
| `memory-block.template.md`          | `#L675-L681` (`_render_block`)                                                                                                                                                       | `{sep}` = `"═" * 46`; `{title}` = header from `memory-block-headers.json`; `{self._usage_pct(target, len(content))}` = `memory-usage.template.md` with `current = len(content)`; `{content}` = entries joined with `"\n§\n"`. An empty store renders `""` (no block).                                                   | Frozen MEMORY/USER block at session start.   |
| `memory-usage.template.md`          | `#L323-L325` (`_usage_pct`)                                                                                                                                                          | `current` = chars in use, `limit` = store limit. The percentage is an integer, floored and capped at 100 (0 when limit is 0). Example: `67% — 1,474/2,200 chars`. Also the `usage` field of success responses.                                                                                                          | Header usage and the response `usage` field. |
| `memory-error-full.md`              | `#L332-L340` (`_add_overflow`)                                                                                                                                                       | `{self._char_count(target):,}` = current chars; `{limit:,}` = limit; `{len(content)}` = new entry length; `{over:,}` = `len("\n§\n".join(entries + [content])) - limit`. The result also carries `current_entries` (live entries) and `usage` (`"{count:,}/{limit:,}"`, L320-L321). Counts toward the retry cap.        | "Memory full" rejection.                     |
| `memory-error-retry-cap.md`         | `#L206-L221` (`_consolidation_failure`)                                                                                                                                              | `{self._consolidation_failures}` = failure count this turn. Returned as `{"success": false, "done": true, "error": …}` once the count exceeds `_MAX_CONSOLIDATION_FAILURES_PER_TURN` (3), i.e. on the 4th consecutive failure. The counter resets at turn start (L203-L204) and after any successful write (L667-L668). | Retry cap (terminal).                        |
| `memory-error-batch-over-budget.md` | `#L632-L634` (in `_batch`)                                                                                                                                                           | `{len(operations)}` = op count; `{_over_limit(new_total, limit)}` = `f"would put memory at {new_total:,}/{limit:,} chars: free at least {new_total - limit:,} chars"` (L129-L130). Gets `memory-error-batch-suffix.md` appended.                                                                                        | Batch over budget.                           |
| `memory-error-batch-suffix.md`      | `#L349` (`_batch_failure`)                                                                                                                                                           | Appended to every batch-abort message. Batch aborts carry `usage` and, for zero-match ops, `closest_entries`, but not `current_entries`.                                                                                                                                                                                | Batch failures.                              |
| `memory-error-refuse-empty.md`      | `#L619-L623` (in `_batch`)                                                                                                                                                           | `{label}` = store file name (`MEMORY.md` / `USER.md`). A batch of exactly one `remove` is exempt. Gets the batch suffix.                                                                                                                                                                                                | Empty-store guard.                           |
| `memory-success-note.md`            | `#L673` (`_success_response`)                                                                                                                                                        | Success response shape: `{"success": true, "done": true, "target": <target>, "usage": <memory-usage.template>, "entry_count": <n>, "message"?: <msg>, …extra, "note": <this>}` (L669-L673). It never echoes the entries.                                                                                                | Success response.                            |
| `memory-success-messages.json`      | `batch` `#L652`                                                                                                                                                                      | `batch`: `{len(operations)}` = op count.                                                                                                                                                                                                                                                                                | Success `message` values.                    |
| `memory-batch-errors.json`          | `_apply_batch_op` `#L521-L569`, `_no_match_error` `#L112-L126`, `_over_limit` `#L129-L130`, `PATCH_DROP_HINT` `#L134`, `_repeated_span_message` `#L137-L139`, `_patch_entry` `#L155` | Per-operation batch errors. `{pos}` = `Operation {i + 1} ({act})`. `noMatch` is followed by `noMatchClosest` when there are closest entries, else `noMatchEnd`; `{hint}` is `noMatchSpansEntries` when old_text holds `§`; `{verb}` = the action. Each gets the batch suffix.                                           | Batch errors.                                |

### System prompt text (`GH:agent/prompt_builder.py`, `GH:agent/system_prompt.py`, `GH:hermes_cli/default_soul.py`)

| File                                            | Source                                                          | Notes                                                                                                                                                                                                      | bettermemory use                        |
| ----------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `memory-guidance.parts/frame-memory-enabled.md` | `#L202-L205`                                                    | Used when MEMORY.md is enabled.                                                                                                                                                                            | `memoryGuidance` (Hermes).              |
| `memory-guidance.parts/skills-unavailable.md`   | `#L218-L221`                                                    | Used without `skill_manage`. bettermemory has no skills tool, so the faithful variant for bettermemory is likely this one.                                                                                 | `memoryGuidance` (Hermes).              |
| `memory-guidance.parts/tail.md`                 | `#L223-L232`                                                    | Always appended.                                                                                                                                                                                           | `memoryGuidance` (Hermes).              |
| `session-search-guidance.md`                    | `agent/prompt_builder.py#L240-L243` (`SESSION_SEARCH_GUIDANCE`) | Injected only when `session_search` is loaded. `_tool_guidance_block` (`agent/system_prompt.py#L289-L311`) joins memory guidance, session-search guidance, skills guidance and kanban guidance with `" "`. | `sessionSearch` (Hermes) guidance line. |
| `default-identity.md`                           | `agent/prompt_builder.py#L160-L168` (`DEFAULT_AGENT_IDENTITY`)  | Used in identity slot #1 only when there is no SOUL.md content (`agent/system_prompt.py#L576-L582`).                                                                                                       | Default when SOUL.md is empty.          |

**SOUL.md framing:** Hermes adds **no framing text** around SOUL.md. `load_soul_md`
(`agent/prompt_builder.py#L1523-L1572`) returns the file's stripped content (after a threat
scan and head/tail truncation to the context-file cap), and `_identity_parts` puts it raw in
slot #1 of the `stable` tier. There is no framing string to vendor. The truncation marker for
context files lives in `_truncate_content` and is not vendored here.

**Block placement:** `_memory_parts` (`agent/system_prompt.py#L548-L573`) appends the MEMORY
block and then the USER block (each only if enabled and non-empty) to the `volatile` tier, after
the skills index. They are rendered once per session from the load-time snapshot.

### Session search (`GH:tools/session_search_tool.py`)

| File                                        | Source                                   | Notes                                                                                    | bettermemory use                                                             |
| ------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `session-search.schema.json`                | `#L1039-L1172` (`SESSION_SEARCH_SCHEMA`) | Full five-shape schema, verbatim.                                                        | `sessionSearch` (Hermes): `session_search` schema and description, verbatim. |
| `session-search-read-truncated.template.md` | `#L790-L791` (`_read_session`)           | `{total}` = message count; `{head}`, `{tail}` = `readHead`, `readTail` in `limits.json`. | Reading a whole session longer than head + tail.                             |

## Limits (`limits.json`)

MEMORY 2,200 chars, USER 1,375 chars, entry delimiter `"\n§\n"`, retry cap 3, `═`×46
separator, and the session-search defaults (discovery 3, max 10; scroll window 5, clamped to
[1, 20]; exclude cap 20; a read shows the first 20 and last 10 messages). Each value carries its source URL with line anchor.

## Not found at this commit, or ambiguous

- **Retry cap semantics:** "3" is the number of failures _allowed_. The terminal message
  appears on the 4th consecutive failure in a turn, and successful writes reset the count.
  This is more precise than "after 3 failed attempts" in the research report.
- **"memory full" vs other failures:** the research quotes one overflow string. At this commit
  there are several over-budget strings (single add, batch, legacy patch, legacy replace). The
  add overflow, batch, patch and refuse-empty strings are vendored. The legacy `replace`
  over-budget string (`#L511-L516`) is not vendored, because `replace` is no longer offered to
  the model.
- **Release:** there is no release tag for this commit (see table above).
- **SOUL.md framing:** none exists upstream (see above).
- **Write-time security scan messages** (`_scan_memory_content` → `tools/threat_patterns.py`)
  are not vendored. They come from a separate threat-pattern module.

## Differences in bettermemory

Where the `hermes.*` plugins differ from Hermes at this commit, and why.

- **Tool results.** Core prefixes a failed tool result with its error tag (`MemoryFullError: `,
  `NotFoundError: `, `InvalidInputError: `). The JSON body after it has Hermes's keys, but is
  serialized without Python's spaces after `,` and `:`.
- **Input shape.** Only the advertised `operations` batch is accepted. The legacy flat shape
  (`compat_args`) is not. Input that fails the schema (unknown target, extra keys, empty
  `operations`) gets core's validation error, not Hermes's own target messages. The removed
  `replace` action still gets `memory-error-replace-removed.md`.
- **Guidance.** `memoryGuidance` injects `frame-memory-enabled` + `skills-unavailable` + `tail`,
  the text Hermes builds when `skill_manage` is not available. bettermemory has no skills tool.
- **Frozen snapshot.** Core stores the whole session-start context per session id and returns
  it on every later `sessionStart()`, so MEMORY and USER stay frozen even when a serverless app
  calls `sessionStart()` per request.
- **Shared chats.** With `visibility: "shared"`, MEMORY and USER blocks are not injected (design
  decision for group chats; Hermes has no such setting).
- **Free-form files.** Hermes reads a file with no `§` as one entry, and so does bettermemory: a
  short OpenClaw MEMORY.md stays one entry and new entries are added after it. When that one entry
  is longer than the store limit (Hermes's drift signal, `_has_oversized_entry`,
  `tools/memory_tool_store.py#L722-L729`), Hermes refuses the write with a drift error and a `.bak`
  snapshot. bettermemory instead converts the file on that write with the OpenClaw migrator's
  `extract_markdown_entries`
  (`NousResearch/hermes-official-plugins@610da681`, `agent-importers/skills/openclaw-migration/scripts/openclaw_to_hermes.py#L586-L659`),
  except that code blocks and tables become entries of their own instead of being dropped, so no
  text is lost.
- **Character counts** use JavaScript string length (UTF-16 code units). Python counts code points.
- **Session search guidance placement.** Hermes joins the memory guidance and
  `session-search-guidance.md` with a space in one tool-guidance paragraph. `sessionSearch` injects
  the line as its own context block right after `memoryGuidance`, so the two are separated by a
  blank line. The wording is unchanged.
- **Transcript source required.** `hermes()` includes `sessionSearch`, so when `transcripts` is
  omitted `betterMemory()` records transcripts itself (`source: "bettermemory"`). With
  `transcripts: false` it throws at startup; the message says to turn them on or remove the plugin.
- **Session search store.** `session_search` reads bettermemory's transcripts
  (`ctx.transcripts`), not Hermes's SQLite `state.db`. Discovery uses the transcript index (or a
  scan when the index is off), not FTS5, so boolean FTS5 syntax is matched as plain words. There is
  no compression lineage: a session is one transcript.
- **Session search message ids.** Hermes's `around_message_id` and `match_message_id` are global
  DB row ids. bettermemory numbers each session's messages from 1 in transcript order and uses that
  number, so the vendored integer schema still holds.
- **Session search results.** Results are raw transcript messages, as upstream (no LLM). Each
  message is `{id, role, content, timestamp}`, with `content` cut at `readMaxContent` (2,000). A
  discovery result carries `session_id`, `when` (first message time), `match_message_id`,
  `messages`, `messages_before` and `messages_after` (counts of messages outside the window). The top
  result (or every result with `detail: "full"`) gets the ±`scrollWindowDefault` window; the others
  get only the anchor message. `role_filter` (default `user,assistant`) filters which messages can
  match, not which are shown. Discovery leaves out the current session. The top-level wrappers
  (`success`, `query`, `count`, `results` / `matches`) are bettermemory's.
- **Searching one session.** `session_search` with `session_id` and `query` matches the query's
  words against that session's messages, ranked by how many words a message holds, not with FTS5.
- **Session search not built:** browsing recent sessions (no args), `sort`, `after`, `before` and
  `profile` (the tool returns an error naming them), `title`, `source`, FTS5 `snippet`,
  `bookend_start` / `bookend_end`, `link`, and the hidden or demoted session sources (bettermemory
  transcripts have no source).
- **Not built:** threat scanning (write time, and the load-time `[BLOCKED: …]` placeholder), the
  drift guard and `.bak` snapshots, write approval and background review, file locks (writes use
  compare-and-swap on the file's etag instead), the `memory_enabled` / `user_profile_enabled`
  toggles and single-target schema, configurable char limits, and SOUL.md seeding and truncation.
