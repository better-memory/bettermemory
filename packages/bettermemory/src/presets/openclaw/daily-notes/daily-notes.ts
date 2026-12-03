import { z } from "zod";

import { definePlugin, type Plugin } from "../../../core/define-plugin.ts";
import { ok } from "../../../core/result/result.ts";
import { type Scope } from "../../../core/scope/scope-path.ts";
import { agentsSection } from "../_utils/agents-section.ts";
import { sliceUtf16Safe } from "../_utils/slice-utf16-safe.ts";
import limits from "../upstream/limits.json" with { type: "json" };
import noteBlock from "../upstream/prompts/daily-notes-block.md";
import fileTruncatedMarker from "../upstream/prompts/daily-notes-file-truncated-marker.md";
import notesContext from "../upstream/prompts/daily-notes-prelude.md";

export interface DailyNotesOptions {
  scope?: Scope;
}

export interface MemoryAppendInput {
  text: string;
}

const { dailyMemoryDays, maxFileChars } = limits.dailyNotesPrelude;
const memorySection = agentsSection("## Memory").split("\n");

const trimNote = (content: string, maxChars: number): string => {
  const trimmed = content.trim();
  return trimmed.length <= maxChars
    ? trimmed
    : `${sliceUtf16Safe(trimmed, 0, maxChars)}${fileTruncatedMarker.slice(0, -1)}`;
};

const formatNote = (relativePath: string, content: string): string =>
  noteBlock
    .slice(0, -1)
    .replace("${sanitizeStartupMemoryLabel(relativePath)}", () =>
      relativePath
        .replaceAll(/[\r\n\t]+/g, " ")
        .replaceAll(/[[\]]/g, "_")
        .replaceAll(/[^A-Za-z0-9._/\- ]+/g, "_")
        .trim(),
    )
    .replace('${content.replaceAll("```", "\\\\`\\\\`\\\\`")}', () =>
      content.replaceAll("```", "\\`\\`\\`"),
    );

export const dailyNotes = (
  options: DailyNotesOptions = {},
): Plugin<{ memory_append: MemoryAppendInput }> =>
  definePlugin({
    id: "dailyNotes",
    scope: options.scope ?? "user",
    tools: {
      memory_append: {
        description: [
          "Append text to today's daily note, memory/YYYY-MM-DD.md. Append only: earlier lines are never changed.",
          ...memorySection.filter(
            (line) =>
              line.startsWith("- **Daily notes:**") ||
              line.startsWith('- Asked to "remember this"'),
          ),
        ].join("\n\n"),
        input: z
          .object({ text: z.string().min(1).describe("The text to append.") })
          .strict(),
        execute: async (input, ctx) => {
          const path = `memory/${ctx.now().toISOString().slice(0, 10)}.md`;
          const stored = await ctx.files.read(path);
          if (!stored.ok) return stored;
          const current = stored.value?.text ?? "";
          const written = await ctx.files.write(
            path,
            `${current}${current === "" || current.endsWith("\n") ? "" : "\n"}${input.text.trimEnd()}\n`,
            stored.value === null
              ? { ifNoneMatch: "*" }
              : { ifMatch: stored.value.etag },
          );
          if (!written.ok) return written;
          return ok(`Appended to ${path}.`);
        },
      },
    },
    hooks: {
      sessionStart: async (ctx) => {
        const today = ctx.now();
        const paths = Array.from(
          { length: dailyMemoryDays.value },
          (_, offset) =>
            `memory/${new Date(
              Date.UTC(
                today.getUTCFullYear(),
                today.getUTCMonth(),
                today.getUTCDate() - offset,
              ),
            )
              .toISOString()
              .slice(0, 10)}.md`,
        );
        const stored = await Promise.all(
          paths.map(async (relativePath) => ({
            relativePath,
            read: await ctx.files.read(relativePath),
          })),
        );
        const notes = stored.flatMap(({ relativePath, read }) => {
          if (!read.ok) {
            ctx.log.warn(
              `bettermemory could not read ${relativePath}: ${read.error.message}`,
            );
            return [];
          }
          const content = read.value?.text ?? "";
          if (content.trim() === "") return [];
          return [
            { relativePath, content: trimNote(content, maxFileChars.value) },
          ];
        });
        if (notes.length === 0) return [];
        return [
          {
            id: "dailyNotes",
            priority: 30,
            text: [
              notesContext.slice(0, -1),
              ...notes.map((note) =>
                formatNote(note.relativePath, note.content),
              ),
            ].join("\n"),
          },
        ];
      },
    },
  });
