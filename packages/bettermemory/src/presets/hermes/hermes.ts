import { type Plugin } from "../../core/define-plugin.ts";
import { memoryFile } from "./memory-file/memory-file.ts";
import { memoryGuidance } from "./memory-guidance/memory-guidance.ts";
import { memoryTool, type MemoryInput } from "./memory-tool/memory-tool.ts";
import {
  sessionSearch,
  type SessionSearchInput,
} from "./session-search/session-search.ts";
import { soulFile } from "./soul-file/soul-file.ts";
import { userFile } from "./user-file/user-file.ts";

export interface Hermes {
  (): Plugin[];
  soulFile: () => Plugin;
  memoryGuidance: () => Plugin;
  memoryFile: () => Plugin;
  userFile: () => Plugin;
  memoryTool: () => Plugin<{ memory: MemoryInput }>;
  sessionSearch: () => Plugin<{ session_search: SessionSearchInput }>;
}

export const hermes: Hermes = Object.assign(
  (): Plugin[] => [
    soulFile(),
    memoryGuidance(),
    sessionSearch(),
    memoryFile(),
    userFile(),
    memoryTool(),
  ],
  {
    soulFile,
    memoryGuidance,
    memoryFile,
    userFile,
    memoryTool,
    sessionSearch,
  },
);
