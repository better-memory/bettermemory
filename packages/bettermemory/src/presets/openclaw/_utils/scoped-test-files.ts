import { expect } from "vitest";

import {
  createScopedFileStore,
  type ScopedFileStore,
} from "../../../core/scope/create-scoped-file-store.ts";
import { parseSessionIds } from "../../../core/scope/parse-session-ids.ts";
import { type Scope, scopeRoot } from "../../../core/scope/scope-path.ts";
import { type FileStore } from "../../../storage/file-store.ts";

export const scopedTestFiles = (
  files: FileStore,
  ids: { userId?: string; groupId?: string } = { userId: "u1" },
  scope: Scope = "user",
): ScopedFileStore => {
  const parsed = parseSessionIds({ sessionId: "test", ...ids });
  if (!parsed.ok) return expect.unreachable(parsed.error.message);
  const root = scopeRoot(scope, parsed.value);
  if (!root.ok) return expect.unreachable(root.error.message);
  return createScopedFileStore(files, root.value);
};
