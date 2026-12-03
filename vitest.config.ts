import { defineConfig } from "vitest/config";

const runE2e = process.env.RUN_E2E === "1";

const unitTests = [
  "packages/*/src/**/*.test.ts",
  "examples/*/**/*.test.ts",
  "scripts/**/*.test.ts",
  "tooling/*/tests/**/*.test.js",
];
const e2eTests = ["**/*.e2e.test.ts"];
const runDocker = process.env.RUN_DOCKER === "1";
const dockerTests = ["**/*.docker.test.ts"];
const runLive = process.env.RUN_LIVE === "1";
const liveTests = ["live/**/*.live.test.ts"];

export default defineConfig({
  plugins: [
    {
      name: "markdown-as-text",
      transform: (code, id) =>
        id.endsWith(".md") ? `export default ${JSON.stringify(code)};` : null,
    },
  ],
  test: {
    environment: "node",
    unstubEnvs: true,
    forceRerunTriggers: [
      "**/package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "**/tsconfig*.json",
      "vitest.config.ts",
      ".github/workflows/ci.yml",
    ],
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: unitTests,
          exclude: [
            "**/node_modules/**",
            "**/dist/**",
            ...e2eTests,
            ...dockerTests,
          ],
        },
      },
      ...(runE2e
        ? [
            {
              extends: true,
              test: {
                name: "e2e",
                include: e2eTests,
                exclude: ["**/node_modules/**", "**/dist/**"],
                testTimeout: 60_000,
              },
            },
          ]
        : []),
      ...(runDocker
        ? [
            {
              extends: true,
              test: {
                name: "docker",
                include: dockerTests,
                exclude: ["**/node_modules/**", "**/dist/**"],
                testTimeout: 30_000,
                hookTimeout: 300_000,
              },
            },
          ]
        : []),
      ...(runLive
        ? [
            {
              extends: true,
              test: {
                name: "live",
                include: liveTests,
                exclude: ["**/node_modules/**", "**/dist/**"],
                testTimeout: 120_000,
              },
            },
          ]
        : []),
    ],
  },
});
