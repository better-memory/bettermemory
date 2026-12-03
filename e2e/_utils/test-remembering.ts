import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  type BetterMemory,
  betterMemory,
  fs,
  type Plugin,
  textSearch,
  userProfile,
} from "../../packages/bettermemory/src/index.ts";
import { openclaw } from "../../packages/bettermemory/src/presets/openclaw/openclaw.ts";
import { type Scenario } from "./scenario.ts";

type Ask = (
  memory: BetterMemory,
  turn: { sessionId: string; userId: string; prompt: string },
) => Promise<string>;

const setups: Record<
  string,
  {
    plugins: () => Plugin[];
    file: string;
    write: { name: string; input: Record<string, unknown> };
    search: string;
  }
> = {
  "the OpenClaw preset": {
    plugins: () => openclaw(),
    file: "users/alice/MEMORY.md",
    write: {
      name: "update_memory",
      input: { action: "replace_all", text: "- Likes green tea.\n" },
    },
    search: "sessions_search",
  },
  "the bettermemory basics": {
    plugins: () => [userProfile(), textSearch()],
    file: "users/alice/USER_PROFILE.md",
    write: {
      name: "update_user_profile",
      input: { action: "replace_all", text: "- Likes green tea.\n" },
    },
    search: "text_search",
  },
};

export const testRemembering = (
  scenario: Scenario,
  ask: Ask,
  { toolName = (name: string) => name } = {},
): void => {
  describe.each(Object.entries(setups))("with %s", (_, setup) => {
    it("saves a memory, shows it to the model next session, and finds the first session by search", async () => {
      const root = join(scenario.cwd, ".bettermemory");
      const memory = betterMemory({
        storage: fs(root),
        transcripts: { source: "bettermemory" },
        plugins: setup.plugins(),
      });
      const first = `${scenario.token}-monday`;
      const second = `${scenario.token}-tuesday`;
      const third = `${scenario.token}-wednesday`;
      scenario.mock.script(first, [
        {
          callTool: {
            name: toolName(setup.write.name),
            input: setup.write.input,
          },
        },
        { say: "Noted." },
      ]);
      await ask(memory, {
        sessionId: "monday",
        userId: "alice",
        prompt: `Remember that I like green tea. ${first}`,
      });
      const file = join(root, setup.file);
      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file, "utf8")).toBe("- Likes green tea.\n");

      scenario.mock.script(second, [{ say: "You like green tea." }]);
      expect(
        await ask(memory, {
          sessionId: "tuesday",
          userId: "alice",
          prompt: `What do I like to drink? ${second}`,
        }),
      ).toBe("You like green tea.");
      expect(scenario.mock.requests(second)[0]?.system).toContain(
        "- Likes green tea.",
      );

      scenario.mock.script(third, [
        {
          callTool: {
            name: toolName(setup.search),
            input: { query: "green tea" },
          },
        },
        { say: "You told me on Monday." },
      ]);
      await ask(memory, {
        sessionId: "wednesday",
        userId: "alice",
        prompt: `When did I mention tea? ${third}`,
      });
      const found = scenario.mock
        .requests(third)
        .at(-1)
        ?.messages.find((message) => message.role === "tool");
      expect(found?.text).toMatch(/"sessionId": ?"monday"/u);
      expect(found?.text).toContain(`Remember that I like green tea. ${first}`);
    });
  });
};
