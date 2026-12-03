import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { noTry } from "../rules/no-try.js";

const ruleTester = new RuleTester({ languageOptions: { parser: tsParser } });

ruleTester.run("no-try", noTry, {
  valid: [{ code: `const p = Promise.resolve(1).catch(() => 0);` }],
  invalid: [
    { code: `try { f(); } catch { g(); }`, errors: [{ messageId: "noTry" }] },
  ],
});
