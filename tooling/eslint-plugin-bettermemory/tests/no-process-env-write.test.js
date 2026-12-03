import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { noProcessEnvWrite } from "../rules/no-process-env-write.js";

const ruleTester = new RuleTester({ languageOptions: { parser: tsParser } });
const filename = "/src/a.test.ts";
const listed = { exceptions: [{ file: "src/a.test.ts", reason: "not yet" }] };

ruleTester.run("no-process-env-write", noProcessEnvWrite, {
  valid: [
    { code: `vi.stubEnv("BETTERMEMORY_HOME", "/tmp/x");`, filename },
    { code: `const home = process.env.HOME;`, filename },
    { code: `if (process.env.CI === "1") {}`, filename },
    { code: `const env = { ...process.env, A: "1" };`, filename },
    { code: `process.env.HOME = "/tmp";`, filename, options: [listed] },
  ],
  invalid: [
    {
      code: `process.env.BETTERMEMORY_HOME = undefined;`,
      filename,
      errors: [{ messageId: "envWrite" }],
    },
    {
      code: `process.env["A"] ??= "1"; delete process.env.B;`,
      filename,
      errors: [{ messageId: "envWrite" }, { messageId: "envWrite" }],
    },
    {
      code: `Object.assign(process.env, { A: "1" }); process.env = {};`,
      filename,
      errors: [{ messageId: "envWrite" }, { messageId: "envWrite" }],
    },
    {
      code: `vi.stubEnv("A", "1");`,
      filename,
      options: [listed],
      errors: [{ messageId: "staleException" }],
    },
  ],
});
