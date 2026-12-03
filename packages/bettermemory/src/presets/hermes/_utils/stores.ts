import { upstream } from "./upstream.ts";

export type Target = "memory" | "user";

export interface EntryStore {
  pluginId: "memoryFile" | "userFile";
  path: "MEMORY.md" | "USER.md";
  limit: number;
  title: string;
}

export const stores: Record<Target, EntryStore> = {
  memory: {
    pluginId: "memoryFile",
    path: "MEMORY.md",
    limit: upstream.limits.memory,
    title: upstream.blockHeaders.memory,
  },
  user: {
    pluginId: "userFile",
    path: "USER.md",
    limit: upstream.limits.user,
    title: upstream.blockHeaders.user,
  },
};
