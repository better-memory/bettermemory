import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { oneValueExportPerFile } from "../rules/one-value-export-per-file.js";

const ruleTester = new RuleTester({ languageOptions: { parser: tsParser } });

ruleTester.run("one-value-export-per-file", oneValueExportPerFile, {
  valid: [
    { code: `export const only = 1;`, filename: "a.ts" },
    {
      code: `export const only = 1; export type T = number;`,
      filename: "a.ts",
    },
    {
      code: `export { a } from "./a.ts"; export { b } from "./b.ts";`,
      filename: "index.ts",
    },
  ],
  invalid: [
    {
      code: `export const a = 1; export const b = 2;`,
      filename: "a.ts",
      errors: [{ messageId: "tooMany" }],
    },
    {
      code: `export const a = 1; export default function f() {}`,
      filename: "a.ts",
      errors: [{ messageId: "tooMany" }],
    },
    {
      code: `export const a = 1; export const b = 2;`,
      filename: "form.schema.ts",
      errors: [{ messageId: "tooMany" }],
    },
    {
      code: `const a = 1; const b = 2; export { a, b };`,
      filename: "a.ts",
      errors: [{ messageId: "tooMany" }],
    },
  ],
});
