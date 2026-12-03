import { expect, it } from "vitest";

import { extractMarkdownEntries } from "./extract-markdown-entries.ts";

it("turns headings, bullets and paragraphs into entries prefixed by their headings", () => {
  expect(
    extractMarkdownEntries(
      [
        "# USER.md",
        "# About",
        "### Work",
        "1. Engineer",
        "## Home",
        "* Lives in Lisbon",
        "Likes",
        "  long walks",
      ].join("\n"),
    ),
  ).toEqual([
    "About > Work: Engineer",
    "About > Home: Lives in Lisbon",
    "About > Home: Likes long walks",
  ]);
});

it("keeps code blocks and tables whole, so converting a file loses no text", () => {
  expect(
    extractMarkdownEntries(
      [
        "## Deploy",
        "```",
        "pnpm build",
        "```",
        "| env | region |",
        "| prod | eu |",
        "Then check.",
      ].join("\n"),
    ),
  ).toEqual([
    "Deploy: ```\npnpm build\n```",
    "Deploy: | env | region |\n| prod | eu |",
    "Deploy: Then check.",
  ]);
});

it("drops repeated entries", () => {
  expect(extractMarkdownEntries("- Uses  pnpm\n- Uses pnpm")).toEqual([
    "Uses  pnpm",
  ]);
});
