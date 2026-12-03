import { spawn } from "node:child_process";

export type CliRun = { code: number; stdout: string; stderr: string };

type RunOnceOptions = {
  /** The mock model's root URL, without `/v1`. */
  mockUrl: string;
  home: string;
  cwd: string;
  prompt: string;
  extraArgs?: readonly string[];
};

export type CliDriver = {
  bin: string;
  version: () => Promise<string>;
  runOnce: (options: RunOnceOptions) => Promise<CliRun>;
};

type RunCliOptions = {
  env: NodeJS.ProcessEnv;
  cwd?: string;
  input?: string;
  timeoutMs?: number;
};

const DEFAULT_TIMEOUT_MS = 120_000;

export const runCli = (
  bin: string,
  args: readonly string[],
  options: RunCliOptions,
): Promise<CliRun> =>
  new Promise((resolve) => {
    const child = spawn(bin, args, {
      env: options.env,
      cwd: options.cwd,
      stdio: ["pipe", "pipe", "pipe"],
      timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (b: Buffer) => out.push(b));
    child.stderr.on("data", (b: Buffer) => err.push(b));
    child.on("error", (error) =>
      resolve({ code: -1, stdout: "", stderr: String(error) }),
    );
    child.on("close", (code, signal) =>
      resolve({
        code: code ?? -1,
        stdout: Buffer.concat(out).toString("utf8"),
        stderr: `${Buffer.concat(err).toString("utf8")}${signal ? `\n(killed by ${signal})` : ""}`,
      }),
    );
    child.stdin.end(options.input ?? "");
  });
