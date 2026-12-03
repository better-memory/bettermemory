import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { noLet } from "../rules/no-let.js";

const ruleTester = new RuleTester({ languageOptions: { parser: tsParser } });

ruleTester.run("no-let", noLet, {
  valid: [{ code: `const a = 1; var b = 2;` }],
  invalid: [{ code: `let a = 1;`, errors: [{ messageId: "noLet" }] }],
});
