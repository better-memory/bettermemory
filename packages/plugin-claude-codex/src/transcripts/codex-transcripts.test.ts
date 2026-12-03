import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { parseSessionIds } from "@bettermemory/core";
import { expect, it } from "vitest";

import { codexTranscripts } from "./codex-transcripts.ts";

const sessionId = "01a1de49-2618-7d52-a2ea-c14a26b9e1ef";
const codexHome = mkdtempSync(join(tmpdir(), "bettermemory-codex-"));
const day = join(codexHome, "sessions", "2026", "11", "15");
mkdirSync(day, { recursive: true });
const message = (role: string, type: string, text: string) => ({
  type: "response_item",
  timestamp: "t",
  payload: { type: "message", role, content: [{ type, text }] },
});
writeFileSync(
  join(day, `rollout-2026-11-15T00-18-18-${sessionId}.jsonl`),
  [
    { type: "session_meta", payload: { id: sessionId } },
    message("developer", "input_text", "rules"),
    message(
      "user",
      "input_text",
      "<environment_context>\n  <cwd>/x</cwd>\n</environment_context>",
    ),
    message("user", "input_text", "remember teal"),
    { type: "event_msg", payload: { type: "token_count" } },
    message("assistant", "output_text", "Noted."),
  ]
    .map((line) => JSON.stringify(line))
    .join("\n"),
);

const source = codexTranscripts(codexHome, "ada");
const ids = parseSessionIds({ sessionId, userId: "ada" });
const keys = ids.ok ? { userId: ids.value.userId } : {};
const id = ids.ok ? ids.value.sessionId : expect.fail("ids");

it("lists Codex rollouts by their session id", async () => {
  expect(await source.listSessions(keys)).toMatchObject({
    ok: true,
    value: [{ sessionId, userId: "ada" }],
  });
});

it("reads user and assistant text with ids that stay the same between reads", async () => {
  const first = await source.getMessages(id, keys);
  const again = await source.getMessages(id, keys);

  expect(source.idStability).toBe("derived");
  expect(first).toMatchObject({
    ok: true,
    value: [
      { role: "user", text: "remember teal" },
      { role: "assistant", text: "Noted." },
    ],
  });
  expect(again).toEqual(first);
});
