import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";

import type {
  ExtensionAPI,
  ExtensionContext,
  ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import { expect, it, vi } from "vitest";

import extension from "./extension.ts";

type Handler = (event: unknown, ctx: ExtensionContext) => Promise<unknown>;

const startPi = () => {
  const handlers = new Map<string, Handler>();
  const tools = new Map<string, ToolDefinition>();
  const pi = {
    on: (event: string, handler: Handler) => handlers.set(event, handler),
    registerTool: (tool: ToolDefinition) => tools.set(tool.name, tool),
  } as unknown as ExtensionAPI;
  extension(pi);
  const cwd = mkdtempSync(join(tmpdir(), "pi-project-"));
  const notices: string[] = [];
  const startSession = async (sessionId: string, trusted = true) => {
    const ctx = {
      cwd,
      isProjectTrusted: () => trusted,
      ui: { notify: (message: string) => notices.push(message) },
      sessionManager: {
        getSessionId: () => sessionId,
        getSessionDir: () => join(cwd, "sessions"),
      },
    } as unknown as ExtensionContext;
    await handlers.get("session_start")?.({ reason: "startup" }, ctx);
    return {
      callTool: (name: string, params: unknown) =>
        tools
          .get(name)
          ?.execute("call-1", params, undefined, undefined, ctx as never),
      systemPromptSections: async (prompt = "hello") => {
        const event = {
          messageType: "user",
          prompt,
          systemPromptOptions: { sections: {} },
        };
        await handlers.get("before_agent_start")?.(event, ctx);
        return event.systemPromptOptions.sections;
      },
      endTurn: (event: unknown) => handlers.get("turn_end")?.(event, ctx),
    };
  };
  return { cwd, tools, notices, startSession };
};

const homeWithMemory = (): string => {
  const home = mkdtempSync(join(tmpdir(), "pi-home-"));
  vi.stubEnv("HOME", home);
  return home;
};

it("registers the OpenClaw tools and writes memory under ~/.bettermemory by default", async () => {
  const home = homeWithMemory();
  const pi = startPi();
  const first = await pi.startSession("s1");

  expect([...pi.tools.keys()]).toContain("update_memory");
  expect(
    await first.callTool("update_memory", {
      action: "replace_all",
      text: "Deploys to Fly.io.",
    }),
  ).toMatchObject({ isError: false });
  expect(
    readFileSync(
      join(home, ".bettermemory", "users", userInfo().username, "MEMORY.md"),
      "utf8",
    ),
  ).toContain("Deploys to Fly.io.");

  const second = await pi.startSession("s2");
  const sections: Record<string, string> = await second.systemPromptSections();
  expect(Object.keys(sections)).toEqual(["bettermemory"]);
  expect(sections["bettermemory"]).toContain("Deploys to Fly.io.");
});

it("hands a tool's error back to Pi as an error result", async () => {
  homeWithMemory();
  const session = await startPi().startSession("s1");

  const result = await session.callTool("update_memory", {
    action: "rewrite",
  });
  expect(result?.isError).toBe(true);
  expect(JSON.stringify(result?.content)).toContain("InvalidInputError");
});

it("reads bettermemory.config.ts only in a project Pi trusts", async () => {
  homeWithMemory();
  const pi = startPi();
  writeFileSync(
    join(pi.cwd, "bettermemory.config.ts"),
    "export default { plugins: [] };\n",
  );

  await pi.startSession("untrusted", false);
  expect(pi.tools.has("update_memory")).toBe(true);
  expect(pi.notices).toEqual([
    expect.stringContaining(
      "trust this project to load bettermemory.config.ts",
    ),
  ]);

  const trusted = startPi();
  writeFileSync(
    join(trusted.cwd, "bettermemory.config.ts"),
    "export default { plugins: [] };\n",
  );
  await trusted.startSession("trusted", true);
  expect(trusted.tools.size).toBe(0);
});

it("names the config file when it is not a bettermemory config", async () => {
  homeWithMemory();
  const pi = startPi();
  writeFileSync(
    join(pi.cwd, "bettermemory.config.ts"),
    'export default { budget: "lots" };\n',
  );

  await expect(pi.startSession("s1")).rejects.toThrow(
    /bettermemory\.config\.ts must default-export a bettermemory config/,
  );
});

it("adds each prompt's turnStart context as its own system prompt section", async () => {
  homeWithMemory();
  const pi = startPi();
  writeFileSync(
    join(pi.cwd, "bettermemory.config.ts"),
    `export default {
  plugins: [{
    id: "echo",
    hooks: { turnStart: (_ctx: unknown, turn: { text: string }) => [{ id: "echo", text: "You said: " + turn.text }] },
  }],
};
`,
  );
  const session = await pi.startSession("s1");

  expect(await session.systemPromptSections("ship it")).toEqual({
    "bettermemory-turn": "You said: ship it",
  });
});

it("records the user's prompt, the assistant message and its tool results at turn end", async () => {
  const home = homeWithMemory();
  const pi = startPi();
  writeFileSync(
    join(pi.cwd, "bettermemory.config.ts"),
    'export default { userId: "ana", transcripts: { source: "bettermemory" } };\n',
  );
  const session = await pi.startSession("s1");

  await session.systemPromptSections("What do we deploy to?");
  await session.endTurn({
    message: {
      role: "assistant",
      content: [{ type: "text", text: "Let me check." }],
    },
    messageEntryId: "e1",
    toolResults: [
      { content: [{ type: "text", text: "fly.toml" }] },
      { content: [{ type: "text", text: "no id" }] },
    ],
    toolResultEntryIds: ["e2"],
  });
  await session.endTurn({
    message: {
      role: "assistant",
      content: [{ type: "text", text: "Fly.io." }],
    },
    messageEntryId: "e3",
    toolResults: [],
    toolResultEntryIds: [],
  });

  const recorded = readFileSync(
    join(home, ".bettermemory", "transcripts", "users", "ana", "s1.jsonl"),
    "utf8",
  )
    .trim()
    .split("\n")
    .map((line) => {
      const { role, text } = JSON.parse(line) as { role: string; text: string };
      return { role, text };
    });
  expect(recorded).toEqual([
    { role: "user", text: "What do we deploy to?" },
    { role: "assistant", text: "Let me check." },
    { role: "tool", text: "fly.toml" },
    { role: "tool", text: "no id" },
    { role: "assistant", text: "Fly.io." },
  ]);
});
