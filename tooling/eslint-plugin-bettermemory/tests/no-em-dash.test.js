import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { noEmDash } from "../rules/no-em-dash.js";

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tsParser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const D = "\u2014";

ruleTester.run("no-em-dash", noEmDash, {
  valid: [
    { code: `const s = "one, two: three (four).";` },
    { code: `const s = "a - b";` },
    { code: `const s = "\\u2014";` },
    { code: "const re = /\\u2014/g;" },
    { code: "const t = `range 1-5`;" },
    { code: `// plain comment, no dash\nconst x = 1;` },
    { code: `const el = <p title="Not set">None</p>;` },
  ],
  invalid: [
    {
      code: `const s = "one ${D} two";`,
      errors: [{ messageId: "emDash", line: 1, column: 16 }],
    },
    {
      code: `const s = 'one ${D} two';`,
      errors: [{ messageId: "emDash" }],
    },
    {
      code: `const t = \`one ${D} \${x} ${D} two\`;`,
      errors: [{ messageId: "emDash" }, { messageId: "emDash" }],
    },
    {
      code: `const re = /a${D}b/;`,
      errors: [{ messageId: "emDash" }],
    },
    {
      code: `// why ${D} because\nconst x = 1;`,
      errors: [{ messageId: "emDash", line: 1 }],
    },
    {
      code: `/* one\n two ${D} three */\nconst x = 1;`,
      errors: [{ messageId: "emDash", line: 2 }],
    },
    {
      code: `const el = <p>Value ${D} none</p>;`,
      errors: [{ messageId: "emDash" }],
    },
    {
      code: `const el = <p title="a ${D} b" />;`,
      errors: [{ messageId: "emDash" }],
    },
    {
      code: `const el = <td>${D}</td>;`,
      errors: [{ messageId: "emDash" }],
    },
  ],
});
