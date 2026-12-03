import { type ContextBlock } from "./define-plugin.ts";

const separator = "\n\n";
const minimumKept = 200;
const markerFor = (cut: number) => `\n[... ${cut} characters cut ...]\n`;
const isLowSurrogate = (text: string, at: number) =>
  /[\uDC00-\uDFFF]/u.test(text.charAt(at));

export interface FittedContext {
  context: string;
  dropped: string[];
  cut: string[];
}

export const fitBudget = (
  blocks: readonly ContextBlock[],
  budget: number,
): FittedContext => {
  const ordered = blocks
    .filter((block) => block.text !== "")
    .toSorted((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  const fitted = ordered.reduce<
    Omit<FittedContext, "context"> & { texts: string[]; left: number }
  >(
    (fitting, { id, text }) => {
      const { texts, left } = fitting;
      const room = left - (texts.length === 0 ? 0 : separator.length);
      if (text.length <= room)
        return {
          ...fitting,
          texts: [...texts, text],
          left: room - text.length,
        };
      const keep = room - markerFor(text.length).length;
      if (keep < minimumKept)
        return { ...fitting, dropped: [...fitting.dropped, id] };
      const headLength = Math.ceil(keep * 0.75);
      const headNewline = text.lastIndexOf("\n", headLength);
      const headEnd =
        headNewline > 0
          ? headNewline
          : headLength - (isLowSurrogate(text, headLength) ? 1 : 0);
      const tailFrom = text.length - (keep - headLength);
      const tailNewline = text.indexOf("\n", tailFrom - 1);
      const tailStart =
        tailNewline === -1
          ? tailFrom + (isLowSurrogate(text, tailFrom) ? 1 : 0)
          : tailNewline + 1;
      const head = text.slice(0, headEnd).trimEnd();
      const tail = text.slice(tailStart).trimStart();
      const truncated =
        head + markerFor(text.length - head.length - tail.length) + tail;
      return {
        ...fitting,
        texts: [...texts, truncated],
        left: room - truncated.length,
        cut: [...fitting.cut, id],
      };
    },
    { texts: [], left: budget, dropped: [], cut: [] },
  );
  return {
    context: fitted.texts.join(separator),
    dropped: fitted.dropped,
    cut: fitted.cut,
  };
};
