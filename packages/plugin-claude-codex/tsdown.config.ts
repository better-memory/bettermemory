import { defineConfig } from "tsdown";

export default defineConfig({
  entry: { bettermemory: "src/bettermemory.ts" },
  format: "esm",
  platform: "node",
  target: "node22",
  dts: false,
  clean: true,
  minify: true,
  outputOptions: { codeSplitting: false },
  banner: { js: "#!/usr/bin/env node" },
  copy: [{ from: "node_modules/jiti/dist/babel.cjs", to: "dist" }],
});
