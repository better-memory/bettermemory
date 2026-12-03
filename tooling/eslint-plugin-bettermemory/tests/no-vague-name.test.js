import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { noVagueName } from "../rules/no-vague-name.js";

const ruleTester = new RuleTester({ languageOptions: { parser: tsParser } });
const filename = "/src/a.ts";
const names = [
  "identifier",
  "data",
  "item",
  { name: "conversation", use: "session" },
];
const options = [{ names }];
const listed = [
  { names, exceptions: [{ file: "src/a.ts", reason: "not yet" }] },
];

ruleTester.run("no-vague-name", noVagueName, {
  valid: [
    {
      code: `const linearIssueIdentifier = issue.identifier;`,
      filename,
      options,
    },
    { code: `db.post.create({ data: { name: "a" } });`, filename, options },
    {
      code: `const { data: posts } = useQuery(postsQuery);`,
      filename,
      options,
    },
    { code: `const x = row.item; obj.data = 1;`, filename, options },
    { code: `const identifier = 1;`, filename, options: listed },
  ],
  invalid: [
    {
      code: `const identifier = issue.identifier;`,
      filename,
      options,
      errors: [{ messageId: "vagueName" }],
    },
    {
      code: `const { data } = useQuery(postsQuery); const [item] = rows;`,
      filename,
      options,
      errors: [{ messageId: "vagueName" }, { messageId: "vagueName" }],
    },
    {
      code: `rows.map((item) => item.id); function load(data = {}) {}`,
      filename,
      options,
      errors: [{ messageId: "vagueName" }, { messageId: "vagueName" }],
    },
    {
      code: `const f = ({ a: { data } }, ...item) => data; try {} catch (data) {}`,
      filename,
      options,
      errors: [
        { messageId: "vagueName" },
        { messageId: "vagueName" },
        { messageId: "vagueName" },
      ],
    },
    {
      code: `const conversation = load();`,
      filename,
      options,
      errors: [
        {
          messageId: "vagueName",
          data: {
            name: "conversation",
            instead:
              "Use the canonical name `session` (CONTRIBUTING.md canonical names).",
          },
        },
      ],
    },
    {
      code: `const posts = 1;`,
      filename,
      options: listed,
      errors: [{ messageId: "staleException" }],
    },
  ],
});
