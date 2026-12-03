import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { layerImports } from "../rules/layer-imports.js";

const ruleTester = new RuleTester({ languageOptions: { parser: tsParser } });
const plugin = "/repo/packages/bettermemory/src/plugins/notes/notes.ts";
const preset =
  "/repo/packages/bettermemory/src/presets/openclaw/soul-file/soul-file.ts";
const adapter =
  "/repo/packages/bettermemory/src/adapters/ai-sdk/with-memory.ts";
const core = "/repo/packages/bettermemory/src/core/call-tool.ts";

const at = (filename, code) => ({ code, filename });
const bad = (filename, code, messageId) => ({
  code,
  filename,
  errors: [{ messageId }],
});

ruleTester.run("layer-imports", layerImports, {
  valid: [
    at(plugin, `import { definePlugin } from "../../core/define-plugin.ts";`),
    at(plugin, `import { z } from "zod";`),
    at(preset, `import { memoryFile } from "../memory-file/memory-file.ts";`),
    at(adapter, `import { tool } from "ai";`),
    at(adapter, `import { readFile } from "node:fs/promises";`),
    at(
      adapter,
      `import { defineAdapter } from "../../core/define-adapter.ts";`,
    ),
    at(core, `import { readFile } from "node:fs/promises";`),
    at(core, `import { notes } from "../plugins/notes/notes.ts";`),
    at(
      "/repo/packages/plugin-pi/src/extension.ts",
      `import fs from "node:fs";`,
    ),
  ],
  invalid: [
    bad(
      plugin,
      `import { readFile } from "node:fs/promises";`,
      "pluginImportsNode",
    ),
    bad(plugin, `import path from "path";`, "pluginImportsNode"),
    bad(preset, `const fs = await import("node:fs");`, "pluginImportsNode"),
    bad(plugin, `import { tool } from "ai";`, "pluginImportsSdk"),
    bad(plugin, `import type { Tool } from "ai";`, "pluginImportsSdk"),
    bad(
      preset,
      `import { query } from "@anthropic-ai/claude-agent-sdk";`,
      "pluginImportsSdk",
    ),
    bad(plugin, `export { Agent } from "@openai/agents";`, "pluginImportsSdk"),
    bad(plugin, `import { openai } from "@ai-sdk/openai";`, "pluginImportsSdk"),
    bad(
      plugin,
      `import { withMemory } from "../../adapters/ai-sdk/with-memory.ts";`,
      "pluginImportsAdapter",
    ),
    bad(
      preset,
      `import { withMemory } from "@bettermemory/core/ai-sdk";`,
      "pluginImportsAdapter",
    ),
    bad(
      adapter,
      `import { notes } from "../../plugins/notes/notes.ts";`,
      "adapterImportsPlugin",
    ),
    bad(
      adapter,
      `export * from "../../presets/openclaw/openclaw.ts";`,
      "adapterImportsPlugin",
    ),
    bad(
      adapter,
      `import { openclaw } from "@bettermemory/core/openclaw";`,
      "adapterImportsPlugin",
    ),
  ],
});
