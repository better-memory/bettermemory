import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  type BetterMemory,
  betterMemory,
  fs,
  userProfile,
} from "@bettermemory/core";

export const seededMemory = (): BetterMemory => {
  const root = mkdtempSync(join(tmpdir(), "bettermemory-live-"));
  mkdirSync(join(root, "users/alice"), { recursive: true });
  writeFileSync(
    join(root, "users/alice/USER_PROFILE.md"),
    "- Favourite drink: green tea.\n",
  );
  return betterMemory({ storage: fs(root), plugins: [userProfile()] });
};
