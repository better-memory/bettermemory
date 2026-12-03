import { existsSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";

// oxlint-disable-next-line node/no-process-env -- the e2e harness is the edge that reads the developer's machine
const env = process.env;
const path = env["PATH"] ?? "/usr/bin:/bin";

const installed = (bin: string): boolean =>
  isAbsolute(bin)
    ? existsSync(bin)
    : path.split(delimiter).some((dir) => existsSync(join(dir, bin)));

export const hostEnv = {
  path,
  // The CLI at $variable, else `name` on PATH, else the first install location that exists.
  bin: (variable: string, name: string, ...elsewhere: string[]): string =>
    env[variable] ?? [name, ...elsewhere].find(installed) ?? name,
};
