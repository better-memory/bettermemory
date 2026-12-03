import tseslint from "typescript-eslint";
import bettermemory from "./tooling/eslint-plugin-bettermemory/index.js";

// Only rules that need the TypeScript checker from inside a JS plugin, or that oxlint lacks.
// Everything else is in oxlint.config.ts.
export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/.turbo/**"] },

  // Disable comments are oxlint's to check.
  { linterOptions: { reportUnusedDisableDirectives: "off" } },

  {
    files: [
      "packages/*/src/**/*.ts",
      "examples/*/src/**/*.ts",
      "examples/*/*.ts",
      "scripts/**/*.ts",
      "e2e/**/*.ts",
      "live/**/*.ts",
    ],
    plugins: { bettermemory, "@typescript-eslint": tseslint.plugin },
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { projectService: true },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: false },
      ],
      "@typescript-eslint/no-unnecessary-condition": "error",
      "@typescript-eslint/strict-boolean-expressions": "error",
      "bettermemory/must-use-result": "error",
      "bettermemory/no-unchecked-cast": "error",
    },
  },
  {
    files: ["**/*.test.ts"],
    rules: { "bettermemory/no-unchecked-cast": "off" },
  },
);
