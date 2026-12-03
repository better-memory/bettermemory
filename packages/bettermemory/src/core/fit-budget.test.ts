import { describe, expect, it } from "vitest";

import { fitBudget } from "./fit-budget.ts";

describe("fitBudget", () => {
  it("joins blocks highest priority first, keeping plugin order on ties", () => {
    expect(
      fitBudget(
        [
          { id: "notes", text: "notes", priority: 10 },
          { id: "soul", text: "soul", priority: 90 },
          { id: "user", text: "user", priority: 10 },
        ],
        10_000,
      ),
    ).toEqual({ context: "soul\n\nnotes\n\nuser", dropped: [], cut: [] });
  });

  it("truncates the lowest-priority block, keeping 75% head and 25% tail", () => {
    const soul = "S".repeat(100);
    const notes = `${"h".repeat(600)}${"m".repeat(800)}${"t".repeat(600)}`;
    const { context, cut: cutIds } = fitBudget(
      [
        { id: "notes", text: notes, priority: 1 },
        { id: "soul", text: soul, priority: 2 },
      ],
      1_000,
    );
    expect(cutIds).toEqual(["notes"]);
    expect(context.length).toBeLessThanOrEqual(1_000);
    expect(context.startsWith(`${soul}\n\nhhh`)).toBe(true);
    expect(context.endsWith("ttt")).toBe(true);
    const cut = /\[\.\.\. (\d+) characters cut \.\.\.\]/.exec(context);
    const [head = "", tail = ""] = context
      .slice(soul.length + 2)
      .split(/\n\[\.\.\. \d+ characters cut \.\.\.\]\n/);
    expect(Number(cut?.[1])).toBe(notes.length - head.length - tail.length);
    expect(head.length / (head.length + tail.length)).toBeCloseTo(0.75, 1);
  });

  it("drops a block that has no room left, and keeps later ones that fit", () => {
    expect(
      fitBudget(
        [
          { id: "big", text: "x".repeat(60), priority: 5 },
          { id: "huge", text: "y".repeat(500), priority: 3 },
          { id: "tiny", text: "z", priority: 1 },
        ],
        70,
      ),
    ).toEqual({
      context: `${"x".repeat(60)}\n\nz`,
      dropped: ["huge"],
      cut: [],
    });
  });

  it("drops a block rather than keep a sliver of it", () => {
    const soul = "S".repeat(100);
    expect(
      fitBudget(
        [
          { id: "soul", text: soul, priority: 2 },
          { id: "notes", text: "n".repeat(1_000), priority: 1 },
        ],
        soul.length + 150,
      ),
    ).toEqual({ context: soul, dropped: ["notes"], cut: [] });
  });

  it.each([1_000, 1_001, 1_002, 1_003])(
    "never leaves a run of three newlines around the cut marker (budget %i)",
    (budget) => {
      const notes = "a paragraph.\n\n".repeat(200);
      const { context } = fitBudget([{ id: "notes", text: notes }], budget);
      expect(context).toContain("characters cut");
      expect(context).not.toContain("\n\n\n");
    },
  );

  it.each([1_000, 1_007, 1_013])(
    "cuts at line ends, so the kept head and tail are whole lines (budget %i)",
    (budget) => {
      const lines = Array.from(
        { length: 100 },
        (_, index) =>
          `memory line ${String(index + 1).padStart(3, "0")} of 100`,
      );
      const { context } = fitBudget(
        [{ id: "memory", text: lines.join("\n") }],
        budget,
      );
      const [head = "", tail = ""] = context.split(
        /\n\[\.\.\. \d+ characters cut \.\.\.\]\n/,
      );
      expect(context).toContain("characters cut");
      expect(
        [...head.split("\n"), ...tail.split("\n")].filter(
          (line) => !lines.includes(line),
        ),
      ).toEqual([]);
    },
  );

  it.each([1_000, 1_001, 1_002])(
    "never splits an emoji when a block has no line to cut at (budget %i)",
    (budget) => {
      const { context } = fitBudget(
        [{ id: "memory", text: "a😀".repeat(1_000) }],
        budget,
      );
      expect(context).toContain("characters cut");
      expect(context).not.toMatch(/\p{Cs}/u);
    },
  );
});
