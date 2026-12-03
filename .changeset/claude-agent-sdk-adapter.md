---
"@bettermemory/core": minor
---

Add `@bettermemory/core/claude-agent-sdk`: `withMemory(memory, { sessionId, userId?, groupId?, visibility?, append?, allowedTools?, hooks?, mcpServers? })` returns `systemPrompt`, `mcpServers`, `allowedTools` and `hooks` to spread into a Claude Agent SDK `query()`. `testAdapter` takes a `toolName` option for harnesses that prefix tool names.
