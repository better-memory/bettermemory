import { defineConfig } from "tsdown";

export default defineConfig({
  entry: { extension: "src/extension.ts" },
  format: "esm",
  platform: "node",
  target: "node22",
  dts: { tsc: { eager: true } },
  clean: true,
});
