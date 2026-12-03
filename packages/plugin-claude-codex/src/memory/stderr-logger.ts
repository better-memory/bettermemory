import { type Logger } from "@bettermemory/core";

const write = (...parts: unknown[]): void => {
  process.stderr.write(`${parts.map(String).join(" ")}\n`);
};

export const stderrLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: write,
  error: write,
};
