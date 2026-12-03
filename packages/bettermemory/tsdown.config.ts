import { defineConfig } from "tsdown";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "ai-sdk": "src/adapters/ai-sdk/with-memory.ts",
    "claude-agent-sdk": "src/adapters/claude-agent-sdk/with-memory.ts",
    hermes: "src/presets/hermes/hermes.ts",
    "openai-agents": "src/adapters/openai-agents/with-memory.ts",
    testing: "src/testing/index.ts",
    openclaw: "src/presets/openclaw/openclaw.ts",
    sqlite: "src/storage/sqlite/create-sqlite-storage.ts",
    postgres: "src/storage/postgres/create-postgres-storage.ts",
    drizzle: "src/storage/drizzle/create-drizzle-storage.ts",
    prisma: "src/storage/prisma/create-prisma-storage.ts",
    cli: "src/cli/cli.ts",
  },
  loader: { ".md": "text" },
  copy: [{ from: "src/testing/mock-model/worker.mjs", flatten: true }],
  format: "esm",
  platform: "node",
  target: "node22",
  dts: true,
  clean: true,
});
