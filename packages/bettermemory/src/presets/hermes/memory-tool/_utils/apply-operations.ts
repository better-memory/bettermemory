import { err, ok, type Result } from "../../../../core/result/result.ts";
import { fill } from "../../_utils/fill.ts";
import { upstream } from "../../_utils/upstream.ts";

export interface Operation {
  action: "add" | "patch" | "remove" | "replace";
  content?: string | undefined;
  old_text?: string | undefined;
}

export interface AppliedOperations {
  working: string[];
  removed: Record<number, string>;
  patched: Record<number, string>;
  patchedAfter: Record<number, string>;
}

export interface OperationFailure {
  missing: boolean;
  message: string;
  closest: string[];
}

const errors = upstream.batchErrors;

const foldForMatch = (text: string) =>
  text
    .replaceAll("\\n", " ")
    .replace(/["`‘’‚‛“”„‟]/g, "'")
    .replace(/[‐-―−]/g, "-")
    .split(/\s+/)
    .filter((word) => word !== "")
    .join(" ");

const wordsOf = (text: string) =>
  new Set(text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? []);

const matchingIndices = (working: string[], span: string) => {
  const exact = working.flatMap((entry, i) => (entry === span ? [i] : []));
  const containing = working.flatMap((entry, i) =>
    entry.includes(span) ? [i] : [],
  );
  const needle = foldForMatch(span);
  const folded = /[\p{L}\p{N}]/u.test(needle)
    ? working.flatMap((entry, i) =>
        foldForMatch(entry).includes(needle) ? [i] : [],
      )
    : [];
  return [exact, containing, folded].find((indices) => indices.length > 0);
};

const closestEntries = (working: string[], span: string) => {
  const words = wordsOf(span);
  return working
    .map((entry, i) => ({
      entry,
      i,
      score:
        words.size === 0
          ? 0
          : [...wordsOf(entry)].filter((word) => words.has(word)).length /
            words.size,
    }))
    .filter(({ score }) => score >= 0.3)
    .toSorted((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, 3)
    .map(({ entry }) => entry);
};

const failure = (
  message: string,
  closest: string[] = [],
  missing = false,
): Result<never, OperationFailure> => err({ missing, message, closest });

export const applyOperations = (
  entries: readonly string[],
  operations: readonly Operation[],
): Result<AppliedOperations, OperationFailure> => {
  const applied: AppliedOperations = {
    working: [...entries],
    removed: {},
    patched: {},
    patchedAfter: {},
  };
  const { working } = applied;
  for (const [index, { action, content = "", old_text = "" }] of [
    ...operations.entries(),
  ]) {
    const pos = { "{pos}": `Operation ${index + 1} (${action})` };
    const span = action === "patch" ? old_text : old_text.trim();
    const replacement = action === "patch" ? content : content.trim();
    if (action === "add") {
      if (replacement === "")
        return failure(fill(errors.addContentRequired, pos));
      if (!working.includes(replacement)) working.push(replacement);
      continue;
    }
    if (span.trim() === "") return failure(fill(errors.oldTextRequired, pos));
    if (action === "patch" && replacement.trim() === "")
      return failure(
        fill(errors.patchContentRequired, {
          ...pos,
          "{PATCH_DROP_HINT}": errors.patchDropHint,
        }),
      );
    const matched = matchingIndices(working, span);
    if (matched === undefined) {
      const closest = closestEntries(working, span);
      return failure(
        `${pos["{pos}"]}: ${fill(errors.noMatch, {
          "{old_text}": span,
          "{hint}": span.includes("§") ? errors.noMatchSpansEntries : "",
          "{verb}": action,
        })}${closest.length > 0 ? errors.noMatchClosest : errors.noMatchEnd}`,
        closest,
        true,
      );
    }
    if (new Set(matched.map((i) => working[i])).size > 1)
      return failure(fill(errors.ambiguous, { ...pos, "{old_text}": span }));
    const [found = 0] = matched;
    const entry = working[found] ?? "";
    if (action === "remove") {
      applied.removed[index + 1] = entry;
      working.splice(found, 1);
      continue;
    }
    const occurrences = [
      ...Array(Math.max(0, entry.length - span.length + 1)).keys(),
    ].filter((start) => entry.startsWith(span, start)).length;
    if (occurrences > 1)
      return failure(
        `${pos["{pos}"]}: ${fill(errors.repeatedSpan, {
          "{old_text}": span,
          "{count}": String(occurrences),
        })}`,
      );
    const after = entry.replace(span, () => replacement);
    if (after === entry)
      return failure(
        `${pos["{pos}"]}: ${fill(errors.patchNoOp, {
          "{old_text}": span,
          "{new_text}": replacement,
        })}`,
      );
    applied.patched[index + 1] = entry;
    applied.patchedAfter[index + 1] = after;
    working.splice(found, 1, after);
  }
  return ok(applied);
};
