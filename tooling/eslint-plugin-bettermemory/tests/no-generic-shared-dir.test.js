import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { noGenericSharedDir } from "../rules/no-generic-shared-dir.js";

const ruleTester = new RuleTester({ languageOptions: { parser: tsParser } });
const at = (filename) => ({ code: `export const x = 1;`, filename });
const bad = (filename) => ({
  ...at(filename),
  errors: [{ messageId: "genericDir" }],
});

ruleTester.run("no-generic-shared-dir", noGenericSharedDir, {
  valid: [
    at("/repo/packages/bettermemory/src/core/_utils/order-blocks.ts"),
    at("/repo/packages/bettermemory/src/core/fit-budget.ts"),
    at("/repo/packages/bettermemory/src/plugins/notes/notes.ts"),
    at("/repo/packages/bettermemory/src/core/utilsish.ts"),
  ],
  invalid: [
    bad("/repo/packages/bettermemory/src/lib/foo.ts"),
    bad("/repo/packages/bettermemory/src/utils/foo.ts"),
    bad("/repo/packages/bettermemory/src/core/helpers/foo.ts"),
    bad("/repo/packages/bettermemory/src/shared/foo.ts"),
    bad("/repo/packages/bettermemory/src/core/utils.ts"),
    bad("/repo/packages/bettermemory/src/core/helpers.ts"),
  ],
});
