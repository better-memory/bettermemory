import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { maxCommentLines } from "../rules/max-comment-lines.js";

const ruleTester = new RuleTester({ languageOptions: { parser: tsParser } });

ruleTester.run("max-comment-lines", maxCommentLines, {
  valid: [
    { code: `// one\nconst x = 1;` },
    { code: `// one\n// two\n// three\nconst x = 1;` },
    { code: `/* one\n two\n three */\nconst x = 1;` },
    { code: `// one\n// two\n// three\n\n// four\nconst x = 1;` },
    { code: `const a = 1; // one\n// two\n// three\n// four\nconst b = 2;` },
    { code: "const s = `\n// not\n// a\n// comment\n// at all\n`;" },
  ],
  invalid: [
    {
      code: `// one\n// two\n// three\n// four\nconst x = 1;`,
      errors: [{ messageId: "tooLong", data: { lines: 4 } }],
    },
    {
      code: `/**\n * one\n * two\n */\nconst x = 1;`,
      errors: [{ messageId: "tooLong", data: { lines: 4 } }],
    },
    {
      code: `function f() {\n  // one\n  // two\n  // three\n  // four\n  return 1;\n}`,
      errors: [{ messageId: "tooLong" }],
    },
  ],
});
