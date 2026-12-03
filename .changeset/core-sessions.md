---
"@bettermemory/core": minor
---

Add `betterMemory()` and `defineAdapter()`. A memory composes plugins (presets flatten, a later plugin with the same id wins), checks their requirements at startup, and gives each session `sessionStart()`, `turnStart()`, `tools`, `callTool()` and `turnEnd()`. A plugin hook that throws is logged and skipped, and the session's context and state are stored in a session record under the session's own scope.
