import { tmpdir } from "node:os";

import { hostEnv } from "./host-env.ts";

export const isolatedEnv = (
  home: string,
  extra: Record<string, string>,
): NodeJS.ProcessEnv => ({
  PATH: hostEnv.path,
  LANG: "en_US.UTF-8",
  TMPDIR: tmpdir(),
  HOME: home,
  XDG_CONFIG_HOME: `${home}/.config`,
  XDG_DATA_HOME: `${home}/.local/share`,
  XDG_CACHE_HOME: `${home}/.cache`,
  ...extra,
});
