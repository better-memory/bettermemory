import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { betterMemory, inMemory, parseSessionIds } from "@bettermemory/core";
import { hermes } from "@bettermemory/core/hermes";
import { expect, it } from "vitest";

import { piTranscripts } from "./pi-transcripts.ts";

const sessionLines = [
  {
    type: "session",
    version: 3,
    id: "s-one",
    timestamp: "2026-11-28T10:00:00.000Z",
    cwd: "/project",
  },
  {
    type: "message",
    id: "a0000001",
    parentId: null,
    timestamp: "2026-11-28T10:00:00.000Z",
    message: { role: "system", content: "", sections: { preamble: "hi" } },
  },
  {
    type: "message",
    id: "a0000002",
    parentId: "a0000001",
    timestamp: "2026-11-28T10:00:01.000Z",
    message: { role: "user", content: "Our deploy target is Fly.io" },
  },
  {
    type: "message",
    id: "a0000003",
    parentId: "a0000002",
    timestamp: "2026-11-28T10:00:02.000Z",
    message: {
      role: "assistant",
      content: [
        { type: "thinking", thinking: "noted" },
        { type: "text", text: "Got it, Fly.io." },
        { type: "toolCall", id: "c1", name: "bash", arguments: {} },
      ],
    },
  },
  {
    type: "message",
    id: "a0000004",
    parentId: "a0000003",
    timestamp: "2026-11-28T10:00:03.000Z",
    message: {
      role: "toolResult",
      toolCallId: "c1",
      toolName: "bash",
      content: [{ type: "text", text: "ok" }],
      isError: false,
    },
  },
  {
    type: "custom",
    id: "a0000005",
    parentId: "a0000004",
    customType: "x",
    data: {},
  },
];

const sessionDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "pi-sessions-"));
  writeFileSync(
    join(dir, "2026-11-28T10-00-00-000Z_s-one.jsonl"),
    `${sessionLines.map((line) => JSON.stringify(line)).join("\n")}\nnot json\n`,
  );
  return dir;
};

it("reads the user, assistant and tool messages of a Pi session file", async () => {
  const source = piTranscripts(sessionDir(), "ana");
  const ids = parseSessionIds({ sessionId: "s-one", userId: "ana" });
  if (!ids.ok) throw ids.error;

  expect(await source.getMessages(ids.value.sessionId, ids.value)).toEqual(
    expect.objectContaining({
      ok: true,
      value: [
        {
          id: "a0000002",
          role: "user",
          text: "Our deploy target is Fly.io",
          at: "2026-11-28T10:00:01.000Z",
        },
        {
          id: "a0000003",
          role: "assistant",
          text: "Got it, Fly.io.",
          at: "2026-11-28T10:00:02.000Z",
        },
        {
          id: "a0000004",
          role: "tool",
          text: "ok",
          at: "2026-11-28T10:00:03.000Z",
        },
      ],
    }),
  );
});

it("lists each Pi session file as a session of the Pi user only", async () => {
  const source = piTranscripts(sessionDir(), "ana");
  const listed = await Promise.all(
    [
      { userId: "ana" },
      { userId: "bob" },
      { userId: "ana", groupId: "team" },
      {},
    ].map(async (keys) => {
      const ids = parseSessionIds({ sessionId: "asking", ...keys });
      if (!ids.ok) return ids.error;
      const sessions = await source.listSessions(ids.value);
      return sessions.ok ? sessions.value : sessions.error;
    }),
  );
  expect(listed).toEqual([[{ sessionId: "s-one", userId: "ana" }], [], [], []]);
});

it("reads no messages for a scope that is not the Pi user", async () => {
  const source = piTranscripts(sessionDir(), "ana");
  const ids = parseSessionIds({ sessionId: "s-one", groupId: "team" });
  if (!ids.ok) throw ids.error;

  expect(await source.getMessages(ids.value.sessionId, ids.value)).toEqual(
    expect.objectContaining({ ok: true, value: [] }),
  );
});

it("finds nothing when Pi has no session folder yet", async () => {
  const ids = parseSessionIds({ sessionId: "asking", userId: "ana" });
  if (!ids.ok) throw ids.error;
  const listed = await piTranscripts(
    join(tmpdir(), "pi-sessions-missing"),
    "ana",
  ).listSessions(ids.value);
  expect(listed.ok && listed.value).toEqual([]);
});

it("lets session search find what was said in a past Pi session", async () => {
  const session = betterMemory({
    storage: inMemory(),
    transcripts: { source: piTranscripts(sessionDir(), "ana") },
    plugins: [hermes.sessionSearch()],
  }).session({ sessionId: "s-two", userId: "ana" });

  const found = await session.callTool("session_search", { query: "Fly.io" });

  expect(found.text).toContain("Fly.io");
});
