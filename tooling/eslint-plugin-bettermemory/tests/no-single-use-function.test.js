import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { noSingleUseFunction } from "../rules/no-single-use-function.js";

const ts = (code) => ({ code, filename: "src/core/x.ts" });
const tsx = (code) => ({ code, filename: "src/core/x.tsx" });

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tsParser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

ruleTester.run("no-single-use-function", noSingleUseFunction, {
  valid: [
    ts(
      `const keyFor = (id: string) => \`k:\${id}\`; export const a = [keyFor("a"), keyFor("b")];`,
    ),
    ts(
      `export const keyFor = (id: string) => \`k:\${id}\`; export const a = keyFor("a");`,
    ),
    ts(
      `const load = (id: string) => { if (!id) return null; return id.trim(); }; export const a = load("a");`,
    ),
    ts(
      `const isText = (v: unknown): v is string => typeof v === "string"; export const a = [1].find(isText);`,
    ),
    ts(
      `const isText = (v: unknown): v is string => typeof v === "string"; export const a = isText(1);`,
    ),
    ts(
      `const count = (n: number): number => (n <= 0 ? 0 : 1 + count(n - 1)); export const a = count(3);`,
    ),
    ts(
      `const subscribe = () => () => undefined; export const a = useSyncExternalStore(subscribe, () => 1);`,
    ),
    ts(
      `const release = (k: string) => k.trim(); export const api = { release };`,
    ),
    ts(
      `const render = (m: { content: string }) => m.content; export const a = [{ content: "x" }].map(render);`,
    ),
    ts(`const six = () => {
  const a = 1;
  const b = 2;
  const c = 3;
  return a + b + c;
};
export const a = six();`),
    ts(
      `const prompt = (n: string) => \`${"x".repeat(160)} \${n}\`; export const a = prompt("n");`,
    ),
    tsx(
      `function Row() { return <div />; } export const List = () => <Row />;`,
    ),
    tsx(
      `export const Card = () => { const onClick = () => undefined; return <div onClick={onClick} />; };`,
    ),
    tsx(
      `export const Form = () => { function onSubmit(v: string) { void v; } return <form onSubmit={handleSubmit(onSubmit)} />; };`,
    ),
    {
      code: `const keyFor = (id: string) => \`k:\${id}\`; export const a = keyFor("a");`,
      filename: "src/core/x.test.ts",
    },
  ],
  invalid: [
    {
      ...ts(
        `const rowLine = (row: { newLine?: number; oldLine?: number }) => row.newLine ?? row.oldLine; export const a = rowLine({});`,
      ),
      errors: [
        { messageId: "singleUse", data: { name: "rowLine", lines: "1" } },
      ],
    },
    {
      ...ts(`const signingSecret = () =>
  process.env.SECRET ?? "dev-insecure-state-secret";
export const sign = (p: string) => \`\${signingSecret()}:\${p}\`;`),
      errors: [
        { messageId: "singleUse", data: { name: "signingSecret", lines: "1" } },
      ],
    },
    {
      ...ts(`const isFresh = (timestamp: string): boolean => {
  const now = Math.floor(Date.now() / 1000);
  return Math.abs(now - Number(timestamp)) <= 300;
};
export const check = (t: string) => (isFresh(t) ? "ok" : "stale");`),
      errors: [
        { messageId: "singleUse", data: { name: "isFresh", lines: "2" } },
      ],
    },
    {
      ...ts(
        `async function copy(text: string) { await navigator.clipboard.writeText(text); } export const a = () => void copy("x");`,
      ),
      errors: [{ messageId: "singleUse", data: { name: "copy", lines: "1" } }],
    },
    {
      ...ts(`export const outer = (xs: string[]) => {
  const clean = (s: string) => s.trim();
  return xs.length ? clean(xs[0]!) : "";
};`),
      errors: [{ messageId: "singleUse", data: { name: "clean", lines: "1" } }],
    },
    {
      ...tsx(
        `const marker = (kind: string) => (kind === "add" ? "+" : " "); export const Cell = ({ kind }: { kind: string }) => <span>{marker(kind)}</span>;`,
      ),
      errors: [
        { messageId: "singleUse", data: { name: "marker", lines: "1" } },
      ],
    },
  ],
});
