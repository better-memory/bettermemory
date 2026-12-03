import { randomBytes } from "node:crypto";
import { gzipSync, zstdCompressSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { type MockModel, startMockModel } from "./start-mock-model.ts";

const state: { mock?: MockModel } = {};
const mock = (): MockModel => state.mock ?? expect.fail("mock not started");
const FIRST_CALL_ID = /^call_[0-9a-f]+_0_0$/;
const newToken = (): string => `tok-${randomBytes(6).toString("hex")}`;

beforeAll(async () => {
  state.mock = await startMockModel();
});
afterAll(async () => {
  await state.mock?.stop();
});

const post = async (
  url: string,
  body: unknown,
  encode: (raw: Buffer) => { body: Buffer; encoding?: string } = (raw) => ({
    body: raw,
  }),
): Promise<{ status: number; json: Record<string, unknown> }> => {
  const encoded = encode(Buffer.from(JSON.stringify(body)));
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": "dummy",
      "anthropic-version": "2023-06-01",
      authorization: "Bearer dummy",
      ...(encoded.encoding === undefined
        ? {}
        : { "content-encoding": encoded.encoding }),
    },
    body: encoded.body,
  });
  return {
    status: response.status,
    json: (await response.json()) as Record<string, unknown>,
  };
};

const saveTool = {
  name: "save_note",
  description: "Save a note",
  input_schema: {
    type: "object",
    properties: { text: { type: "string" } },
    required: ["text"],
  },
};

describe("strict mode", () => {
  it("rejects a request no script matches and names it", async () => {
    const before = mock().unmatched().length;
    const { status, json } = await post(`${mock().anthropicUrl}/v1/messages`, {
      model: "claude-test",
      max_tokens: 64,
      messages: [{ role: "user", content: "nobody scripted this" }],
    });

    expect(status).toBe(400);
    expect(JSON.stringify(json)).toContain("nobody scripted this");
    expect(mock().unmatched().slice(before)).toEqual([
      expect.stringMatching(
        /no script matches POST \/v1\/messages \(anthropic\).*nobody scripted this/,
      ),
    ]);
  });

  it("rejects a request past the end of its script", async () => {
    const token = newToken();
    mock().script(token, [{ callTool: { name: "f", input: {} } }]);
    const url = `${mock().openaiUrl}/chat/completions`;
    const user = { role: "user", content: `hi ${token}` };
    const first = await post(url, { model: "gpt-test", messages: [user] });
    const choice = (first.json["choices"] as Record<string, unknown>[])[0];
    const assistant = choice?.["message"] as Record<string, unknown>;
    const call = (assistant["tool_calls"] as Record<string, unknown>[])[0];
    const before = mock().unmatched().length;

    const second = await post(url, {
      model: "gpt-test",
      messages: [
        user,
        assistant,
        { role: "tool", tool_call_id: call?.["id"], content: "done" },
      ],
    });

    expect(second.status).toBe(400);
    expect(mock().unmatched().slice(before)).toEqual([
      expect.stringContaining(`script for ${token} has no step 1`),
    ]);
  });

  it("serves each step once and rejects a repeat of the same request", async () => {
    const token = newToken();
    mock().script(token, [{ say: "only once" }]);
    const request = {
      model: "claude-test",
      max_tokens: 64,
      messages: [{ role: "user", content: `title this ${token}` }],
    };
    const first = await post(`${mock().anthropicUrl}/v1/messages`, request);
    const before = mock().unmatched().length;

    const again = await post(`${mock().anthropicUrl}/v1/messages`, request);

    expect(JSON.stringify(first.json)).toContain("only once");
    expect(again.status).toBe(400);
    expect(mock().unmatched().slice(before)).toEqual([
      expect.stringContaining(
        `step 0 of the script for ${token} was already served`,
      ),
    ]);
  });

  it("rejects and records a path that is not a model endpoint", async () => {
    const before = mock().unmatched().length;

    const counted = await post(
      `${mock().anthropicUrl}/v1/messages/count_tokens`,
      { model: "claude-test", messages: [] },
    );
    const listed = await fetch(`${mock().openaiUrl}/models`);

    expect([counted.status, listed.status]).toEqual([400, 400]);
    expect(mock().unmatched().slice(before)).toEqual([
      expect.stringContaining("POST /v1/messages/count_tokens is not a model"),
      expect.stringContaining("GET /v1/models is not a model"),
    ]);
  });
});

describe("tool call round trip", () => {
  it("anthropic messages", async () => {
    const token = newToken();
    mock().script(token, [
      { callTool: { name: "save_note", input: { text: "likes tea" } } },
      { sayToolResult: true },
    ]);
    const url = `${mock().anthropicUrl}/v1/messages`;
    const user = { role: "user", content: `remember I like tea ${token}` };
    const first = await post(url, {
      model: "claude-test",
      max_tokens: 256,
      system: "you are a test agent",
      tools: [saveTool],
      messages: [user],
    });
    expect(first.status).toBe(200);
    expect(first.json["stop_reason"]).toBe("tool_use");
    const toolUse = (first.json["content"] as Record<string, unknown>[]).find(
      (b) => b["type"] === "tool_use",
    );
    expect(toolUse).toMatchObject({
      name: "save_note",
      input: { text: "likes tea" },
    });
    expect(String(toolUse?.["id"])).toMatch(FIRST_CALL_ID);

    const second = await post(url, {
      model: "claude-test",
      max_tokens: 256,
      system: [{ type: "text", text: "you are a test agent" }],
      tools: [saveTool],
      messages: [
        user,
        { role: "assistant", content: [toolUse] },
        {
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: toolUse?.["id"],
              content: [{ type: "text", text: "saved note 42" }],
            },
          ],
        },
      ],
    });
    expect(second.json["content"]).toEqual([
      expect.objectContaining({ type: "text", text: "saved note 42" }),
    ]);

    const requests = mock().requests(token);
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({
      api: "anthropic",
      system: "you are a test agent",
      messages: [{ role: "user", text: `remember I like tea ${token}` }],
    });
    expect(requests[0]?.tools).toEqual([
      {
        name: "save_note",
        description: "Save a note",
        inputSchema: saveTool.input_schema,
      },
    ]);
    expect(requests[1]?.messages).toContainEqual(
      expect.objectContaining({ role: "tool", text: "saved note 42" }),
    );
  });

  it("openai chat completions", async () => {
    const token = newToken();
    mock().script(token, [
      { callTool: { name: "save_note", input: { text: "likes tea" } } },
      { sayToolResult: true },
    ]);
    const url = `${mock().openaiUrl}/chat/completions`;
    const messages = [
      { role: "system", content: "you are a test agent" },
      { role: "user", content: `remember I like tea ${token}` },
    ];
    const tools = [
      {
        type: "function",
        function: {
          name: saveTool.name,
          description: saveTool.description,
          parameters: saveTool.input_schema,
        },
      },
    ];
    const first = await post(
      url,
      { model: "gpt-test", tools, messages },
      (raw) => ({ body: gzipSync(raw), encoding: "gzip" }),
    );
    const choice = (first.json["choices"] as Record<string, unknown>[])[0];
    const assistant = choice?.["message"] as Record<string, unknown>;
    const call = (assistant["tool_calls"] as Record<string, unknown>[])[0];
    expect(call).toMatchObject({ function: { name: "save_note" } });
    expect(String(call?.["id"])).toMatch(FIRST_CALL_ID);
    const fn = call?.["function"] as { arguments: string };
    expect(JSON.parse(fn.arguments)).toEqual({ text: "likes tea" });

    const second = await post(url, {
      model: "gpt-test",
      tools,
      messages: [
        ...messages,
        assistant,
        { role: "tool", tool_call_id: call?.["id"], content: "saved note 42" },
      ],
    });
    const reply = (second.json["choices"] as Record<string, unknown>[])[0];
    expect(reply?.["message"]).toMatchObject({ content: "saved note 42" });

    const requests = mock().requests(token);
    expect(requests.map((r) => r.api)).toEqual(["openai-chat", "openai-chat"]);
    expect(requests[0]?.system).toBe("you are a test agent");
    expect(requests[1]?.messages).toContainEqual(
      expect.objectContaining({ role: "tool", text: "saved note 42" }),
    );
  });

  it("openai responses", async () => {
    const token = newToken();
    mock().script(token, [
      { callTool: { name: "save_note", input: { text: "likes tea" } } },
      { sayToolResult: true },
    ]);
    const url = `${mock().openaiUrl}/responses`;
    const input = [
      {
        type: "message",
        role: "developer",
        content: [{ type: "input_text", text: "memory: likes coffee" }],
      },
      {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: `remember I like tea ${token}` }],
      },
    ];
    const tools = [
      {
        type: "function",
        name: saveTool.name,
        description: saveTool.description,
        parameters: saveTool.input_schema,
      },
    ];
    const zstd = (raw: Buffer): { body: Buffer; encoding: string } => ({
      body: zstdCompressSync(raw),
      encoding: "zstd",
    });
    const first = await post(
      url,
      { model: "gpt-test", instructions: "you are a test agent", tools, input },
      zstd,
    );
    const call = (first.json["output"] as Record<string, unknown>[]).find(
      (o) => o["type"] === "function_call",
    );
    expect(call).toMatchObject({ name: "save_note" });
    expect(String(call?.["call_id"])).toMatch(FIRST_CALL_ID);
    expect(JSON.parse(String(call?.["arguments"]))).toEqual({
      text: "likes tea",
    });

    const second = await post(
      url,
      {
        model: "gpt-test",
        instructions: "you are a test agent",
        tools,
        input: [
          ...input,
          call,
          {
            type: "function_call_output",
            call_id: call?.["call_id"],
            output: "saved note 42",
          },
        ],
      },
      zstd,
    );
    expect(JSON.stringify(second.json["output"])).toContain("saved note 42");

    const requests = mock().requests(token);
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({
      api: "openai-responses",
      system: "you are a test agent\n\nmemory: likes coffee",
    });
    expect(requests[1]?.messages).toContainEqual(
      expect.objectContaining({ role: "tool", text: "saved note 42" }),
    );
  });
});
