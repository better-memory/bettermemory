import path from "node:path";
import { fileURLToPath } from "node:url";
import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { mustUseResult } from "../rules/must-use-result.js";

const fixtureDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "fixture",
);

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tsParser,
    parserOptions: {
      projectService: {
        allowDefaultProject: ["*.ts"],
        defaultProject: "tsconfig.json",
      },
      tsconfigRootDir: fixtureDir,
    },
  },
});

ruleTester.run("must-use-result", mustUseResult, {
  valid: [
    {
      code: `import { getThing } from "./result-brand"; const r = getThing(); void r;`,
      filename: path.join(fixtureDir, "a.ts"),
    },
    {
      code: `import { getThing } from "./result-brand"; function f() { return getThing(); }`,
      filename: path.join(fixtureDir, "b.ts"),
    },
    {
      code: `import { getThingAsync } from "./result-brand"; async function f() { const r = await getThingAsync(); void r; }`,
      filename: path.join(fixtureDir, "c.ts"),
    },
  ],
  invalid: [
    {
      code: `import { getThing } from "./result-brand"; getThing();`,
      filename: path.join(fixtureDir, "d.ts"),
      errors: [{ messageId: "mustUse" }],
    },
    {
      code: `import { getThingAsync } from "./result-brand"; async function f() { await getThingAsync(); }`,
      filename: path.join(fixtureDir, "e.ts"),
      errors: [{ messageId: "mustUse" }],
    },
  ],
});
