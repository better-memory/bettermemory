---
"@bettermemory/core": minor
---

Add `@bettermemory/core/openai-agents`: `withMemory(memory, { sessionId, userId?, groupId?, visibility?, instructions? })` returns `instructions` and `tools` to spread into an OpenAI Agents SDK `Agent`, and `rememberRun(result)` to record the run as the turn.
