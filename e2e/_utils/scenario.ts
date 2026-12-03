import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect } from "vitest";

import {
  type MockModel,
  startMockModel,
} from "../../packages/bettermemory/src/testing/mock-model/start-mock-model.ts";

type Run = { token: string; root: string; home: string; cwd: string };

export type Scenario = {
  readonly mock: MockModel;
  readonly token: string;
  readonly home: string;
  readonly cwd: string;
};

const unset = (what: string): never =>
  expect.fail(`scenario.${what} is only set inside a test`);

export const useScenario = (): Scenario => {
  const state: {
    mock: MockModel | undefined;
    run: Run | undefined;
    seen: number;
  } = { mock: undefined, run: undefined, seen: 0 };

  beforeAll(async () => {
    state.mock = await startMockModel();
  });
  afterAll(async () => {
    await state.mock?.stop();
  });
  beforeEach(() => {
    const token = `tok-${randomBytes(6).toString("hex")}`;
    const root = realpathSync(mkdtempSync(join(tmpdir(), "bettermemory-e2e-")));
    const home = join(root, "home");
    const cwd = join(root, "project");
    mkdirSync(home);
    mkdirSync(cwd);
    state.run = { token, root, home, cwd };
    state.seen = state.mock?.unmatched().length ?? 0;
  });
  afterEach(() => {
    const unmatched = state.mock?.unmatched().slice(state.seen) ?? [];
    if (state.run)
      rmSync(state.run.root, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      });
    state.run = undefined;
    expect(unmatched, "the mock model got requests no script matched").toEqual(
      [],
    );
  });

  return {
    get mock() {
      return state.mock ?? unset("mock");
    },
    get token() {
      return state.run?.token ?? unset("token");
    },
    get home() {
      return state.run?.home ?? unset("home");
    },
    get cwd() {
      return state.run?.cwd ?? unset("cwd");
    },
  };
};
