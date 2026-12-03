import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { noTypesFile } from "../rules/no-types-file.js";

const ruleTester = new RuleTester({ languageOptions: { parser: tsParser } });

ruleTester.run("no-types-file", noTypesFile, {
  valid: [
    {
      code: `export const x = 1;`,
      filename: "/packages/bettermemory/src/core/fit-budget.ts",
    },
    {
      code: `export const x = 1;`,
      filename: "/packages/bettermemory/src/core/typeshare.ts",
    },
  ],
  invalid: [
    {
      code: `export type X = number;`,
      filename: "/packages/bettermemory/src/core/types.ts",
      errors: [{ messageId: "noTypesFile" }],
    },
    {
      code: `export type X = number;`,
      filename: "/packages/bettermemory/src/core/session.types.ts",
      errors: [{ messageId: "noTypesFile" }],
    },
  ],
});
