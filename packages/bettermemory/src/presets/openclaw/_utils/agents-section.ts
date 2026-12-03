import agentsTemplate from "../upstream/templates/AGENTS.md";
import { toolReferences } from "./tool-references.ts";

const lines = agentsTemplate.split("\n");
const hashesOf = (line: string): number | undefined =>
  /^(#+) /u.exec(line)?.[1]?.length;

export const agentsSection = (heading: string): string => {
  const start = lines.indexOf(heading);
  if (start === -1) return "";
  const level = hashesOf(heading) ?? 0;
  const end = lines.findIndex((line, at) => {
    const hashes = hashesOf(line);
    return at > start && hashes !== undefined && hashes <= level;
  });
  return toolReferences.reduce(
    (text, [upstream, ours]) => text.replace(upstream, () => ours),
    lines
      .slice(start, end === -1 ? undefined : end)
      .join("\n")
      .trimEnd(),
  );
};
