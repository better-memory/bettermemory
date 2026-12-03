export const sliceUtf16Safe = (
  text: string,
  start: number,
  end: number = text.length,
): string => {
  const from = start < 0 ? Math.max(text.length + start, 0) : start;
  const to = Math.min(end, text.length);
  if (to <= from) return "";
  const splitsPair = (at: number): boolean =>
    at > 0 &&
    at < text.length &&
    /[\uD800-\uDBFF]/u.test(text.charAt(at - 1)) &&
    /[\uDC00-\uDFFF]/u.test(text.charAt(at));
  return text.slice(
    splitsPair(from) ? from + 1 : from,
    splitsPair(to) ? to - 1 : to,
  );
};
