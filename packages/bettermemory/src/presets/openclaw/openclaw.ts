import { type Plugin } from "../../core/define-plugin.ts";
import { dailyNotes } from "./daily-notes/daily-notes.ts";
import { identityFile } from "./identity-file/identity-file.ts";
import { memoryFile } from "./memory-file/memory-file.ts";
import { memoryGet } from "./memory-get/memory-get.ts";
import { memoryGuidance } from "./memory-guidance/memory-guidance.ts";
import { memorySearch } from "./memory-search/memory-search.ts";
import { sessionSearch } from "./session-search/session-search.ts";
import { soulFile } from "./soul-file/soul-file.ts";
import { userFile } from "./user-file/user-file.ts";

export type { DailyNotesOptions } from "./daily-notes/daily-notes.ts";
export type { IdentityFileOptions } from "./identity-file/identity-file.ts";
export type { MemoryFileOptions } from "./memory-file/memory-file.ts";
export type { MemoryGetOptions } from "./memory-get/memory-get.ts";
export type { MemorySearchOptions } from "./memory-search/memory-search.ts";
export type { SessionSearchOptions } from "./session-search/session-search.ts";
export type { SoulFileOptions } from "./soul-file/soul-file.ts";
export type { UserFileOptions } from "./user-file/user-file.ts";

export interface OpenClawOptions {
  sessionSearch?: boolean;
}

export const openclaw: ((options?: OpenClawOptions) => Plugin[]) & {
  memoryGuidance: typeof memoryGuidance;
  soulFile: typeof soulFile;
  identityFile: typeof identityFile;
  userFile: typeof userFile;
  memoryFile: typeof memoryFile;
  dailyNotes: typeof dailyNotes;
  memoryGet: typeof memoryGet;
  memorySearch: typeof memorySearch;
  sessionSearch: typeof sessionSearch;
} = Object.assign(
  (options: OpenClawOptions = {}): Plugin[] => [
    memoryGuidance(),
    soulFile(),
    identityFile(),
    userFile(),
    memoryFile(),
    dailyNotes(),
    memoryGet(),
    memorySearch(),
    ...(options.sessionSearch === false ? [] : [sessionSearch()]),
  ],
  {
    memoryGuidance,
    soulFile,
    identityFile,
    userFile,
    memoryFile,
    dailyNotes,
    memoryGet,
    memorySearch,
    sessionSearch,
  },
);
