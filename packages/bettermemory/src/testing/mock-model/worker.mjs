import { createServer, request } from "node:http";
import { parentPort, workerData } from "node:worker_threads";
import * as zlib from "node:zlib";

import { LLMock } from "@copilotkit/aimock";

const ack = new Int32Array(workerData.ack);
const records = workerData.records;
const scripts = [];
const MARKER = "__bettermemory_mock_reply__";
const DECODERS = {
  gzip: zlib.gunzipSync,
  deflate: zlib.inflateSync,
  br: zlib.brotliDecompressSync,
  zstd: zlib.zstdDecompressSync,
};
const API_BY_PATH = {
  "/v1/messages": "anthropic",
  "/v1/chat/completions": "openai-chat",
  "/v1/responses": "openai-responses",
};
// Side endpoints a CLI calls besides the model, forwarded to aimock as "METHOD /path". Anything
// else is rejected and recorded. None is needed yet: Claude Code (nonessential traffic off), Codex
// and Pi only call the model.
const SIDE_ENDPOINTS = new Set([]);

const decode = (buf, encoding) => {
  const decoder = Object.hasOwn(DECODERS, encoding)
    ? DECODERS[encoding]
    : undefined;
  const text = (decoder ? decoder(buf) : buf).toString("utf8");
  return text.startsWith("{") ? JSON.parse(text) : null;
};

const strings = (value) =>
  typeof value === "string"
    ? [value]
    : value && typeof value === "object"
      ? Object.values(value).flatMap(strings)
      : [];

const textOf = (content) =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content
          .filter((p) => typeof p?.text === "string")
          .map((p) => p.text)
          .join("\n")
      : "";

const parseInput = (args) =>
  typeof args === "string" ? JSON.parse(args || "{}") : (args ?? {});

const message = (role, text, extra = {}) => ({
  role,
  text,
  toolCalls: [],
  ...extra,
});

const isSystem = (m) =>
  (m.type === "message" || m.type === undefined) &&
  (m.role === "system" || m.role === "developer");

const anthropicMessage = (m) => {
  if (typeof m.content === "string") return [message(m.role, m.content)];
  const blocks = m.content ?? [];
  const results = blocks
    .filter((b) => b.type === "tool_result")
    .map((b) =>
      message("tool", textOf(b.content), { toolCallId: b.tool_use_id }),
    );
  const text = textOf(blocks.filter((b) => b.type === "text"));
  const toolCalls = blocks
    .filter((b) => b.type === "tool_use")
    .map((b) => ({ id: b.id, name: b.name, input: b.input ?? {} }));
  const own =
    text || toolCalls.length ? [message(m.role, text, { toolCalls })] : [];
  return [...results, ...own];
};

const chatMessage = (m) => [
  m.role === "tool"
    ? message("tool", textOf(m.content), { toolCallId: m.tool_call_id })
    : message(m.role, textOf(m.content), {
        toolCalls: (m.tool_calls ?? []).map((c) => ({
          id: c.id,
          name: c.function.name,
          input: parseInput(c.function.arguments),
        })),
      }),
];

const responsesItem = (i) => {
  if (i.type === "function_call")
    return [
      message("assistant", "", {
        toolCalls: [
          { id: i.call_id, name: i.name, input: parseInput(i.arguments) },
        ],
      }),
    ];
  if (i.type === "function_call_output")
    return [message("tool", textOf(i.output), { toolCallId: i.call_id })];
  if (i.type === "message" || i.type === undefined)
    return [message(i.role, textOf(i.content))];
  return [];
};

// Codex groups MCP tools under a namespace tool; record them as namespace.name.
const responsesTools = (tools, namespace) =>
  (tools ?? []).flatMap((t) =>
    Array.isArray(t.tools)
      ? responsesTools(t.tools, t.name)
      : t.type === "function"
        ? [
            {
              name: namespace ? `${namespace}.${t.name}` : t.name,
              description: t.description ?? "",
              inputSchema: t.parameters ?? {},
            },
          ]
        : [],
  );

const SHAPE_BY_API = {
  anthropic: (body) => ({
    top: body.system,
    entries: body.messages ?? [],
    toMessages: anthropicMessage,
    tools: (body.tools ?? []).map((t) => ({
      name: t.name,
      description: t.description ?? "",
      inputSchema: t.input_schema ?? {},
    })),
  }),
  "openai-chat": (body) => ({
    top: undefined,
    entries: body.messages ?? [],
    toMessages: chatMessage,
    tools: (body.tools ?? [])
      .filter((t) => t.type === "function")
      .map((t) => ({
        name: t.function.name,
        description: t.function.description ?? "",
        inputSchema: t.function.parameters ?? {},
      })),
  }),
  "openai-responses": (body) => ({
    top: body.instructions,
    entries:
      typeof body.input === "string"
        ? [{ role: "user", content: body.input }]
        : (body.input ?? []),
    toMessages: responsesItem,
    tools: responsesTools(body.tools),
  }),
};

const normalize = (api, body) => {
  const { top, entries, toMessages, tools } = SHAPE_BY_API[api](body);
  return {
    tools,
    system: [
      textOf(top),
      ...entries.filter(isSystem).map((e) => textOf(e.content)),
    ]
      .filter(Boolean)
      .join("\n\n"),
    messages: entries.filter((e) => !isSystem(e)).flatMap(toMessages),
  };
};

// Call ids are call_<script>_<step>_<n>: the latest result for a script names the step that ran.
const stepFor = (normalized, text) =>
  scripts.reduceRight((found, script) => {
    if (found) return found;
    const prefix = `call_${script.id}_`;
    const mine = normalized.messages.filter(
      (m) => m.role === "tool" && m.toolCallId?.startsWith(prefix),
    );
    const last = mine.at(-1);
    if (!last && !text.includes(script.prompt)) return null;
    const ran = last ? Number(last.toolCallId.split("_")[2]) : -1;
    const index = ran + 1;
    return {
      script,
      index,
      call: mine.length,
      step: script.steps[index],
      output: last?.text ?? "",
    };
  }, null);

const replyFor = ({ script, index, call, step, output }) => {
  if ("say" in step) return { content: step.say };
  if ("sayToolResult" in step)
    return { content: output || "(empty tool result)" };
  return {
    toolCalls: [
      {
        id: `call_${script.id}_${index}_${call}`,
        name: step.callTool.name,
        arguments: JSON.stringify(step.callTool.input),
        ...(step.callTool.namespace
          ? { namespace: step.callTool.namespace }
          : {}),
      },
    ],
  };
};

const withReply = (body, reply) => {
  const { system: _system, instructions: _instructions, ...rest } = body;
  const marker = { role: "user", content: `${MARKER}${JSON.stringify(reply)}` };
  return "input" in body
    ? { ...rest, input: [marker] }
    : { ...rest, messages: [marker] };
};

const lastUserText = (req) => {
  const m = req.messages.findLast((x) => x.role === "user");
  return textOf(m?.content);
};

const mock = new LLMock({ port: 0, strict: true, responsesTools: "extended" });
mock.on({ predicate: (req) => lastUserText(req).startsWith(MARKER) }, (req) =>
  JSON.parse(lastUserText(req).slice(MARKER.length)),
);
await mock.start();
const upstream = new URL(mock.url);

const forward = (req, res, body, headers) => {
  const out = request(
    {
      host: upstream.hostname,
      port: upstream.port,
      path: req.url,
      method: req.method,
      headers,
    },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    },
  );
  out.on("error", () => res.writeHead(502).end());
  out.end(body);
};

const describe = (req, api, normalized) => {
  const last = normalized.messages.findLast((m) => m.role === "user");
  const said = (last?.text ?? "").replace(/\s+/g, " ").slice(-200);
  return `${req.method} ${req.url} (${api}), last user message: "${said}"`;
};

const reject = (res, problem) => {
  records.postMessage({ kind: "unmatched", problem });
  const body = JSON.stringify({
    type: "error",
    error: {
      type: "invalid_request_error",
      message: `mock model: ${problem}`,
    },
  });
  res.writeHead(400, { "content-type": "application/json" }).end(body);
};

const handle = (req, res, raw) => {
  const path = (req.url ?? "").split("?")[0];
  const api = req.method === "POST" ? API_BY_PATH[path] : undefined;
  if (!api && SIDE_ENDPOINTS.has(`${req.method} ${path}`))
    return forward(req, res, raw, req.headers);
  if (!api)
    return reject(
      res,
      `${req.method} ${req.url} is not a model endpoint the mock serves. If a CLI needs it, add it to SIDE_ENDPOINTS.`,
    );
  const body = decode(raw, req.headers["content-encoding"]);
  if (!body)
    return reject(res, `${req.method} ${req.url} sent a body that isn't JSON`);
  const normalized = normalize(api, body);
  const found = stepFor(normalized, strings(body).join("\n"));
  records.postMessage({
    kind: "request",
    record: { api, path, token: found?.script.prompt, ...normalized },
  });
  if (!found)
    return reject(
      res,
      `no script matches ${describe(req, api, normalized)}. Put the test's token in the prompt and script it.`,
    );
  if (!found.step)
    return reject(
      res,
      `script for ${found.script.prompt} has no step ${found.index}: ${describe(req, api, normalized)}`,
    );
  if (found.script.served.has(found.index))
    return reject(
      res,
      `step ${found.index} of the script for ${found.script.prompt} was already served: ${describe(req, api, normalized)}`,
    );
  found.script.served.add(found.index);
  const rewritten = JSON.stringify(withReply(body, replyFor(found)));
  const {
    "content-encoding": _encoding,
    "transfer-encoding": _transfer,
    ...headers
  } = req.headers;
  forward(req, res, rewritten, {
    ...headers,
    "content-length": Buffer.byteLength(rewritten),
  });
};

const proxy = createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(chunks);
    try {
      handle(req, res, raw);
    } catch (error) {
      reject(res, `${req.method} ${req.url} broke the mock: ${error}`);
    }
  });
});
proxy.on("upgrade", (req, socket) => {
  records.postMessage({
    kind: "unmatched",
    problem: `${req.method} ${req.url} asked to upgrade the connection (${req.headers.upgrade}); the mock only serves HTTP`,
  });
  socket.on("error", () => undefined);
  socket.end("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
});
proxy.on("clientError", (_error, socket) => socket.destroy());
await new Promise((resolve) => proxy.listen(0, "127.0.0.1", resolve));

parentPort.on("message", (msg) => {
  scripts.push({ ...msg, served: new Set() });
  Atomics.store(ack, 0, 1);
  Atomics.notify(ack, 0);
});

parentPort.postMessage({ url: `http://127.0.0.1:${proxy.address().port}` });
