---
"@bettermemory/core": minor
---

Add the `hermes` preset at `@bettermemory/core/hermes`: Hermes Agent's SOUL.md, MEMORY.md and USER.md with its `memory` tool, and its `session_search` tool over bettermemory's transcripts, using Hermes's vendored text and limits. Core gains `Plugin.preset` (`PresetName`), plugin requirements (`requires: [{ plugin, preset? }]`, so `Requirement` is now `Capability | PluginRequirement`), and `ctx.transcripts.getMessages(sessionId)` to read one past session in the plugin's scope.
