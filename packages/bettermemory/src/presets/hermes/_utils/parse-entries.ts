import { upstream } from "./upstream.ts";

export const parseEntries = (text: string): string[] => [
  ...new Set(
    text
      .replace(/^\ufeff/, "")
      .split(upstream.entryDelimiter)
      .map((entry) => entry.trim())
      .filter((entry) => entry !== ""),
  ),
];
