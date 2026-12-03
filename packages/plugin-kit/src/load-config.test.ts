import { mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

import { loadConfig } from "./load-config.ts";

const configIn = (cwd: string) =>
  loadConfig([join(cwd, "bettermemory.config.ts")], { fsCache: false });

const project = (): string => mkdtempSync(join(tmpdir(), "plugin-config-"));

it("takes the zero-config path when the project has no bettermemory.config.ts", async () => {
  expect(await configIn(project())).toEqual(
    expect.objectContaining({ ok: true, value: {} }),
  );
});

it("loads the project's bettermemory.config.ts and reloads it when it changes", async () => {
  const cwd = project();
  const path = join(cwd, "bettermemory.config.ts");
  writeFileSync(path, "export default { budget: 500 as number };\n");
  utimesSync(path, 1, 1);
  expect(await configIn(cwd)).toMatchObject({ value: { budget: 500 } });

  writeFileSync(path, 'export default { budget: 700, userId: "ana" };\n');
  utimesSync(path, 2, 2);
  expect(await configIn(cwd)).toMatchObject({
    value: { budget: 700, userId: "ana" },
  });
});

it("names the file and the bad field when the config is invalid", async () => {
  const cwd = project();
  writeFileSync(
    join(cwd, "bettermemory.config.ts"),
    'export default { budget: "lots" };\n',
  );
  const loaded = await configIn(cwd);
  expect(loaded.ok).toBe(false);
  expect(!loaded.ok && loaded.error.message).toMatch(
    /bettermemory\.config\.ts must default-export a bettermemory config:[\s\S]*budget/,
  );
});
