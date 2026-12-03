---
"@bettermemory/core": minor
---

Add `fs()` storage (the default, `./.bettermemory/`) and give `inMemory()` an index and transcripts. Storage accepts a path, a `FileStore` or `{ files, index?, transcripts? }`. Add the `transcripts` setting: with `source: "bettermemory"` (the default when a plugin needs transcripts; `transcripts: false` turns them off) each turn is recorded as JSONL, and every transcript source is indexed for BM25 and fuzzy search. Plugins that require `transcripts` search past sessions of their own user or group with `ctx.transcripts.search(query, { limit, fuzzy, semantic, sessionId, pastSessionsOnly })`; a shared session searches only its group's sessions.
