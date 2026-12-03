import path from "node:path";
import { fileURLToPath } from "node:url";
import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { noUncheckedCast } from "../rules/no-unchecked-cast.js";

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

ruleTester.run("no-unchecked-cast", noUncheckedCast, {
  valid: [
    {
      code: `const x: unknown = 1; const y = x as unknown;`,
      filename: path.join(fixtureDir, "uc1.ts"),
    },
    {
      code: `const x = [1, 2] as const;`,
      filename: path.join(fixtureDir, "uc2.ts"),
    },
    {
      code: `const x: string | number = 1; const y = x as number;`,
      filename: path.join(fixtureDir, "uc3.ts"),
    },
  ],
  invalid: [
    {
      code: `const x: unknown = 1; const y = x as { a: string };`,
      filename: path.join(fixtureDir, "uc4.ts"),
      errors: [{ messageId: "unchecked" }],
    },
    {
      code: `const x = JSON.parse("{}"); const y = x as Record<string, unknown>;`,
      filename: path.join(fixtureDir, "uc5.ts"),
      errors: [{ messageId: "unchecked" }],
    },
  ],
});
