import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { noThrow } from "../rules/no-throw.js";

const ruleTester = new RuleTester({ languageOptions: { parser: tsParser } });

ruleTester.run("no-throw", noThrow, {
  valid: [
    {
      code: `const e = new Error("x"); export const r = { ok: false, error: e };`,
    },
  ],
  invalid: [
    { code: `throw new Error("x");`, errors: [{ messageId: "noThrow" }] },
  ],
});
