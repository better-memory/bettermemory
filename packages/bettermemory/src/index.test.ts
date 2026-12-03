import { expect, it } from "vitest";

import * as bettermemory from "./index.ts";

it("exposes the public API", () => {
  expect(Object.keys(bettermemory).toSorted()).toEqual([
    "BetterMemoryConfigError",
    "InvalidInputError",
    "MemoryFullError",
    "MissingScopeIdError",
    "NotFoundError",
    "PluginError",
    "StorageConflictError",
    "StorageError",
    "TaggedError",
    "betterMemory",
    "defineAdapter",
    "definePlugin",
    "err",
    "fromPromise",
    "fromThrowable",
    "fs",
    "inMemory",
    "notes",
    "ok",
    "parseSessionIds",
    "semanticSearch",
    "textSearch",
    "userProfile",
  ]);
});
