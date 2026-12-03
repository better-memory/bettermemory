/* oxlint-disable bettermemory/one-value-export-per-file -- every ScopedPath is built here and nowhere else */
import { InvalidInputError, MissingScopeIdError } from "../result/errors.ts";
import { err, ok, type Result } from "../result/result.ts";
import { type SessionIds } from "./parse-session-ids.ts";

export type Scope = "user" | "group" | "global";
export type ScopedPath = string & { readonly _brand: "ScopedPath" };
export type ScopeRoot = string & { readonly _brand: "ScopeRoot" };

const sessionsFolder = "_sessions";
const indexFolder = "_index";
const transcriptsFolder = "transcripts";

const encodeId = (id: string): string =>
  id.replaceAll(/[^a-z0-9_-]/gu, (char) =>
    [...new TextEncoder().encode(char)]
      .map((byte) => `~${byte.toString(16).padStart(2, "0")}`)
      .join(""),
  );

export const decodeId = (encoded: string): string =>
  encoded.replaceAll(/(?:~[0-9a-f]{2})+/gu, (run) =>
    new TextDecoder().decode(
      Uint8Array.from(run.slice(1).split("~"), (hex) =>
        Number.parseInt(hex, 16),
      ),
    ),
  );

export const scopeRoot = (
  scope: Scope,
  ids: Pick<SessionIds, "userId" | "groupId">,
): Result<ScopeRoot, MissingScopeIdError> => {
  if (ids.userId === undefined && ids.groupId === undefined)
    return ok("global/" as ScopeRoot);
  const root = {
    user:
      ids.userId === undefined ? undefined : `users/${encodeId(ids.userId)}/`,
    group:
      ids.groupId === undefined
        ? undefined
        : `groups/${encodeId(ids.groupId)}/`,
    global: "global/",
  }[scope];
  if (root === undefined)
    return err(
      new MissingScopeIdError(
        `The scope is "${scope}" but the session has no ${scope}Id. Pass ${scope}Id to memory.session(), or pass no ids at all for a single-user agent.`,
      ),
    );
  return ok(root as ScopeRoot);
};

export const scopePath = (
  root: ScopeRoot,
  path: string,
): Result<ScopedPath, InvalidInputError> => {
  const segments = path.split("/");
  if (
    /[\\\u0000-\u001f]/u.test(path) ||
    segments.some((segment) => ["", ".", ".."].includes(segment)) ||
    segments[0]?.toLowerCase() === sessionsFolder
  )
    return err(
      new InvalidInputError(
        `${JSON.stringify(path)} must be a file path inside the plugin's scope: relative, with no empty, "." or ".." parts, no "\\" or control characters, no leading or trailing "/", and not under "${sessionsFolder}/", which bettermemory keeps for itself.`,
      ),
    );
  return ok(`${root}${path}` as ScopedPath);
};

export const scopeListPrefix = (
  root: ScopeRoot,
  prefix: string,
): Result<ScopedPath, InvalidInputError> => {
  if (prefix === "") return ok(root as string as ScopedPath);
  const folder = prefix.endsWith("/");
  const scoped = scopePath(root, folder ? prefix.slice(0, -1) : prefix);
  if (!scoped.ok) return scoped;
  return ok((folder ? `${scoped.value}/` : scoped.value) as ScopedPath);
};

export const sessionRecordPath = (
  ids: SessionIds,
): Result<ScopedPath, MissingScopeIdError> => {
  const root = scopeRoot(ids.userId === undefined ? "group" : "user", ids);
  if (!root.ok) return root;
  return ok(
    `${root.value}${sessionsFolder}/${encodeId(ids.sessionId)}.json` as ScopedPath,
  );
};

export const indexFilePath = (collection: string): ScopedPath =>
  `${indexFolder}/${encodeId(collection)}.json` as ScopedPath;

export const transcriptFolder = ({
  userId,
  groupId,
}: Pick<SessionIds, "userId" | "groupId">): ScopedPath =>
  `${transcriptsFolder}/${
    userId === undefined
      ? groupId === undefined
        ? "global"
        : `groups/${encodeId(groupId)}`
      : `users/${encodeId(userId)}`
  }/` as ScopedPath;

export const transcriptPath = (ids: SessionIds): ScopedPath =>
  `${transcriptFolder(ids)}${encodeId(ids.sessionId)}.jsonl` as ScopedPath;
