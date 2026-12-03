import limits from "../upstream/limits.json" with { type: "json" };
import truncationMarker from "../upstream/prompts/truncation-marker.md";
import { sliceUtf16Safe } from "./slice-utf16-safe.ts";

interface Kept {
  headChars: number;
  tailChars: number;
}

const markerTemplate = truncationMarker.slice(0, -1);
const headRatio = limits.bootstrap.headRatio.value;
const tailRatio = limits.bootstrap.tailRatio.value;
const attempts = 3;

export const trimBootstrapContent = (
  content: string,
  fileName: string,
  maxChars: number,
): string => {
  const trimmed = content.trimEnd();
  if (trimmed.length <= maxChars) return trimmed;
  const markerFor = ({ headChars, tailChars }: Kept) =>
    markerTemplate
      .replaceAll("${fileName}", () => fileName)
      .replace("${headChars}", () => String(headChars))
      .replace("${tailChars}", () => String(tailChars))
      .replace("${trimmed.length}", () => String(trimmed.length));
  const renderedLength = (kept: Kept) =>
    kept.headChars +
    kept.tailChars +
    markerFor(kept).length +
    Number(kept.headChars > 0) +
    Number(kept.tailChars > 0);
  const settle = (kept: Kept, attempt: number): Kept => {
    if (attempt === attempts) return kept;
    const budget = Math.max(
      0,
      maxChars - (renderedLength(kept) - kept.headChars - kept.tailChars),
    );
    const next = {
      headChars: Math.floor(budget * headRatio),
      tailChars: Math.floor(budget * tailRatio),
    };
    if (next.headChars === kept.headChars && next.tailChars === kept.tailChars)
      return kept;
    return settle(next, attempt + 1);
  };
  const shrink = (kept: Kept): Kept => {
    const overflow = renderedLength(kept) - maxChars;
    if (overflow <= 0 || (kept.headChars === 0 && kept.tailChars === 0))
      return kept;
    return shrink(
      kept.tailChars > 0
        ? { ...kept, tailChars: Math.max(0, kept.tailChars - overflow) }
        : { ...kept, headChars: Math.max(0, kept.headChars - overflow) },
    );
  };
  const kept = shrink(settle({ headChars: 0, tailChars: 0 }, 0));
  return [
    sliceUtf16Safe(trimmed, 0, kept.headChars),
    markerFor(kept),
    kept.tailChars > 0 ? sliceUtf16Safe(trimmed, -kept.tailChars) : "",
  ]
    .filter((part) => part.length > 0)
    .join("\n");
};
