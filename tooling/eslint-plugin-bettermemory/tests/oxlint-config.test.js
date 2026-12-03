import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, test } from "vitest";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const src = "packages/bettermemory/src";
const fixture = mkdtempSync(join(tmpdir(), "oxlint-config-"));

afterAll(() => rmSync(fixture, { recursive: true, force: true }));

const files = {
  "oxlint.config.ts": `import config from "${repo}/oxlint.config.ts";
export default {
  ...config,
  options: { typeAware: false },
  jsPlugins: [{ name: "bettermemory", specifier: "${repo}/tooling/eslint-plugin-bettermemory/index.js" }],
};`,
  [`${src}/index.ts`]: `export { a } from "./a.ts";\nexport { b } from "./b.ts";`,
  [`${src}/plugins/notes/hits.ts`]: `export const hits = 1;`,
  [`${src}/plugins/notes/match.ts`]: `export const match = 1;`,
  [`${src}/plugins/notes/uses-adapter.ts`]: `import { w } from "../../adapters/x/w.ts";\nexport const n = w;`,
  [`${src}/core/two-values.ts`]: `export const a = 1;\nexport const b = 2;`,
};

for (const [path, text] of Object.entries(files)) {
  mkdirSync(dirname(join(fixture, path)), { recursive: true });
  writeFileSync(join(fixture, path), text);
}

// oxlint exits 1 when it finds errors, so read stdout without checking the status.
const lint = () => {
  const ran = spawnSync(
    join(repo, "node_modules/.bin/oxlint"),
    ["-c", "oxlint.config.ts", "--format", "json", "packages"],
    { cwd: fixture, encoding: "utf8" },
  );
  return JSON.parse(ran.stdout).diagnostics.map(
    (d) => `${d.filename} ${d.code}`,
  );
};

test("the repo's oxlint config flags what the repo's rules forbid and nothing else", () => {
  expect(lint().sort()).toEqual([
    `${src}/core/two-values.ts bettermemory(one-value-export-per-file)`,
    `${src}/plugins/notes/match.ts bettermemory(no-vague-name)`,
    `${src}/plugins/notes/uses-adapter.ts bettermemory(layer-imports)`,
  ]);
});
