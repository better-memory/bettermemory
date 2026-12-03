interface Walk {
  entries: string[];
  headings: string[];
  paragraph: string[];
  block: string[];
  inCode: boolean;
}

const fileHeading = /\b(MEMORY|USER|SOUL|AGENTS|TOOLS|IDENTITY)\.md\b/i;

export const extractMarkdownEntries = (text: string): string[] => {
  const withHeadings = (headings: string[], body: string) => {
    const prefix = headings
      .filter((heading) => heading !== "" && !fileHeading.test(heading))
      .join(" > ");
    return prefix === "" ? body : `${prefix}: ${body}`;
  };
  const flushed = (walk: Walk): Walk => {
    const paragraph = walk.paragraph
      .map((line) => line.trim())
      .join(" ")
      .trim();
    const verbatim = walk.block.join("\n");
    return {
      ...walk,
      paragraph: [],
      block: [],
      entries: [paragraph, verbatim]
        .filter((text) => text !== "")
        .reduce(
          (entries, text) => [...entries, withHeadings(walk.headings, text)],
          walk.entries,
        ),
    };
  };
  const walked = text
    .split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/)
    .reduce<Walk>(
      (walk, rawLine) => {
        const line = rawLine.trimEnd();
        const stripped = line.trim();
        if (stripped.startsWith("```"))
          return walk.inCode
            ? {
                ...flushed({ ...walk, block: [...walk.block, line] }),
                inCode: false,
              }
            : { ...flushed(walk), block: [line], inCode: true };
        if (walk.inCode) return { ...walk, block: [...walk.block, line] };
        const heading = /^(#{1,6})\s+(.*\S)\s*$/.exec(stripped);
        if (heading?.[1] !== undefined && heading[2] !== undefined) {
          const flushedWalk = flushed(walk);
          return {
            ...flushedWalk,
            headings: [
              ...flushedWalk.headings.slice(0, heading[1].length - 1),
              heading[2].trim(),
            ],
          };
        }
        const bullet = /^\s*(?:[-*]|\d+\.)\s+(.*\S)\s*$/.exec(line);
        if (bullet?.[1] !== undefined) {
          const flushedWalk = flushed(walk);
          return {
            ...flushedWalk,
            entries: [
              ...flushedWalk.entries,
              withHeadings(flushedWalk.headings, bullet[1].trim()),
            ],
          };
        }
        if (stripped.startsWith("|") && stripped.endsWith("|"))
          return {
            ...flushed({ ...walk, block: [] }),
            block: [...walk.block, stripped],
          };
        if (stripped === "") return flushed(walk);
        const continued = walk.block.length === 0 ? walk : flushed(walk);
        return { ...continued, paragraph: [...continued.paragraph, stripped] };
      },
      { entries: [], headings: [], paragraph: [], block: [], inCode: false },
    );
  const seen = new Set<string>();
  return flushed(walked).entries.flatMap((entry) => {
    const normalized = entry.trim().split(/\s+/).join(" ");
    if (normalized === "" || seen.has(normalized)) return [];
    seen.add(normalized);
    return [entry.trim()];
  });
};
