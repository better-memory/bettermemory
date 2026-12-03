---
"bettermemory": minor
---

Add `bettermemory/ai-sdk`: `withMemory(memory, { sessionId, userId?, groupId?, visibility?, instructions? })` returns `instructions`, `tools`, `prepareStep`, `onStart` and `onEnd` to spread into a Vercel AI SDK `ToolLoopAgent` (or `generateText` / `streamText` with a `stopWhen`). `defineAdapter()` now returns that `withMemory(memory, options)` function. Add `testAdapter(name, runTurn, { turnStart? })` to `bettermemory/testing`, a conformance suite every adapter runs against a mock model.
