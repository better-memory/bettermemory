import { randomBytes } from "node:crypto";
import {
  MessageChannel,
  Worker,
  receiveMessageOnPort,
} from "node:worker_threads";
import { assert } from "vitest";

type Step =
  | { say: string }
  | {
      callTool: {
        name: string;
        input: Record<string, unknown>;
        // OpenAI Responses only: the namespace Codex groups MCP tools under.
        namespace?: string | undefined;
      };
    }
  | { sayToolResult: true };

type ModelApi = "anthropic" | "openai-chat" | "openai-responses";

type RecordedToolCall = {
  id: string;
  name: string;
  input: unknown;
};

type RecordedMessage = {
  role: "user" | "assistant" | "tool";
  text: string;
  toolCalls: RecordedToolCall[];
  toolCallId?: string;
};

type RecordedTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

type RecordedRequest = {
  api: ModelApi;
  path: string;
  token: string | undefined;
  system: string;
  messages: RecordedMessage[];
  tools: RecordedTool[];
};

export type MockModel = {
  url: string;
  anthropicUrl: string;
  openaiUrl: string;
  script: (token: string, steps: readonly Step[]) => void;
  requests: (token?: string) => RecordedRequest[];
  unmatched: () => string[];
  stop: () => Promise<number>;
};

type WorkerReport =
  | { kind: "request"; record: RecordedRequest }
  | { kind: "unmatched"; problem: string };

const ACK_TIMEOUT_MS = 5_000;

export const startMockModel = async (): Promise<MockModel> => {
  const ack = new Int32Array(new SharedArrayBuffer(4));
  const channel = new MessageChannel();
  const worker = new Worker(new URL("worker.mjs", import.meta.url), {
    workerData: { ack: ack.buffer, records: channel.port2 },
    transferList: [channel.port2],
  });
  const url = await new Promise<string>((resolve, reject) => {
    worker.once("message", (m: { url: string }) => resolve(m.url));
    worker.once("error", reject);
  });
  const recorded: RecordedRequest[] = [];
  const problems: string[] = [];
  const drain = (): void => {
    const next: { message: WorkerReport } | undefined = receiveMessageOnPort(
      channel.port1,
    );
    if (!next) return;
    if (next.message.kind === "request") recorded.push(next.message.record);
    else problems.push(next.message.problem);
    drain();
  };

  return {
    url,
    anthropicUrl: url,
    openaiUrl: `${url}/v1`,
    script: (token, steps) => {
      Atomics.store(ack, 0, 0);
      worker.postMessage({
        id: randomBytes(4).toString("hex"),
        prompt: token,
        steps,
      });
      assert(
        Atomics.wait(ack, 0, 0, ACK_TIMEOUT_MS) !== "timed-out",
        "mock model did not register the script",
      );
    },
    requests: (token) => {
      drain();
      return token === undefined
        ? [...recorded]
        : recorded.filter((r) => r.token === token);
    },
    unmatched: () => {
      drain();
      return [...problems];
    },
    stop: () => {
      channel.port1.close();
      return worker.terminate();
    },
  };
};
