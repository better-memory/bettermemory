import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { noMockOwnModule } from "../rules/no-mock-own-module.js";

const ruleTester = new RuleTester({ languageOptions: { parser: tsParser } });
const filename = "/packages/bettermemory/src/core/call-tool.test.ts";
const seams = ["~/adapters/ai-sdk/model/**", "~/core/llm-client"];
const options = [{ seams }];
const listed = [
  {
    seams,
    exceptions: [
      {
        file: "packages/bettermemory/src/core/call-tool.test.ts",
        reason: "not yet",
      },
    ],
  },
];
const pluginFilename = "/packages/plugin-pi/src/hook/extension.test.ts";
const pluginOptions = [
  { root: "packages/plugin-pi/src", seams: ["~/spawn-pi"] },
];

ruleTester.run("no-mock-own-module", noMockOwnModule, {
  valid: [
    { code: `vi.mock("node:child_process");`, filename, options },
    { code: `vi.mock("ai");`, filename, options },
    { code: `vi.mock("./llm-client");`, filename, options },
    { code: `vi.mock("./llm-client.ts");`, filename, options },
    { code: `vi.mock("../adapters/ai-sdk/model/openai");`, filename, options },
    { code: `vi.mock("~/adapters/ai-sdk/model");`, filename, options },
    {
      code: `vi.mock("../spawn-pi.js");`,
      filename: pluginFilename,
      options: pluginOptions,
    },
    { code: `vi.mock("./fit-budget");`, filename, options: listed },
  ],
  invalid: [
    {
      code: `vi.mock("./fit-budget", () => ({}));`,
      filename,
      options,
      errors: [
        { messageId: "mockOwnModule", data: { module: "~/core/fit-budget" } },
      ],
    },
    {
      code: `vi.doMock("../storage/fs/create-fs-storage");`,
      filename,
      options,
      errors: [
        {
          messageId: "mockOwnModule",
          data: { module: "~/storage/fs/create-fs-storage" },
        },
      ],
    },
    {
      code: `vi.mock("@bettermemory/core/testing");`,
      filename,
      options,
      errors: [
        {
          messageId: "mockOwnModule",
          data: { module: "@bettermemory/core/testing" },
        },
      ],
    },
    {
      code: `vi.mock("~/adapters/ai-sdkish/model");`,
      filename,
      options,
      errors: [{ messageId: "mockOwnModule" }],
    },
    {
      code: `vi.mock("../_utils/read-config.js");`,
      filename: pluginFilename,
      options: pluginOptions,
      errors: [
        {
          messageId: "mockOwnModule",
          data: { module: "~/_utils/read-config" },
        },
      ],
    },
    {
      code: `vi.mock("./llm-client");`,
      filename,
      options: listed,
      errors: [{ messageId: "staleException" }],
    },
  ],
});
