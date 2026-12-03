import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { parseSessionIds } from "@bettermemory/core";
import { expect, it } from "vitest";

import { claudeCodeTranscripts } from "./claude-code-transcripts.ts";

const configDir = mkdtempSync(join(tmpdir(), "bettermemory-claude-"));
const project = join(configDir, "projects", "-Users-ada-app");
mkdirSync(join(project, "s1", "subagents"), { recursive: true });
writeFileSync(
  join(project, "s1.jsonl"),
  [
    { type: "queue-operation", sessionId: "s1" },
    {
      type: "user",
      uuid: "u1",
      timestamp: "t1",
      message: { role: "user", content: "remember teal" },
    },
    {
      type: "user",
      uuid: "m1",
      isMeta: true,
      message: { role: "user", content: "injected" },
    },
    {
      type: "assistant",
      uuid: "a1",
      message: {
        role: "assistant",
        content: [
          { type: "tool_use", id: "x", name: "Bash", input: {} },
          { type: "text", text: "Noted." },
        ],
      },
    },
    {
      type: "user",
      uuid: "r1",
      message: {
        role: "user",
        content: [{ type: "tool_result", content: "ok" }],
      },
    },
    {
      type: "assistant",
      uuid: "side",
      isSidechain: true,
      message: { role: "assistant", content: "sub" },
    },
  ]
    .map((line) => JSON.stringify(line))
    .join("\n") + "\nnot json\n",
);
writeFileSync(join(project, "s1", "subagents", "agent-1.jsonl"), "");

const source = claudeCodeTranscripts(configDir, "ada");
const ada = parseSessionIds({ sessionId: "s1", userId: "ada" });
const keys = ada.ok ? { userId: ada.value.userId } : {};
const s1 = ada.ok ? ada.value.sessionId : expect.fail("ids");

it("lists Claude Code sessions as the user's, and only theirs", async () => {
  expect(await source.listSessions(keys)).toMatchObject({
    ok: true,
    value: [{ sessionId: "s1", userId: "ada" }],
  });
  expect(await source.listSessions({})).toMatchObject({ ok: true, value: [] });
});

it("reads the user and assistant text with Claude Code's message uuids", async () => {
  expect(await source.getMessages(s1, keys)).toMatchObject({
    ok: true,
    value: [
      { id: "u1", role: "user", text: "remember teal", at: "t1" },
      { id: "a1", role: "assistant", text: "Noted." },
    ],
  });
  expect(await source.getMessages(s1, { ...keys, after: "u1" })).toMatchObject({
    ok: true,
    value: [{ id: "a1" }],
  });
});
