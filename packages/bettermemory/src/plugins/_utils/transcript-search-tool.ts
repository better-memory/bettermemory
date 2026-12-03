import { z } from "zod";

import {
  type ToolInputSchema,
  type ToolSpec,
} from "../../core/define-plugin.ts";
import { NotFoundError } from "../../core/result/errors.ts";
import { err, ok } from "../../core/result/result.ts";
import { type Scope } from "../../core/scope/scope-path.ts";
import { editDistance } from "./edit-distance.ts";

export interface TranscriptSearchInput {
  query: string;
}

export interface TranscriptSearchPluginOptions {
  scope?: Scope;
  limit?: number;
}

const excerptChars = 200;
const leadChars = 60;
const fuzzyFraction = 0.2;

export const transcriptSearchTool = ({
  description,
  queryDescription,
  semantic,
  limit,
}: {
  description: string;
  queryDescription: string;
  semantic: boolean;
  limit: number;
}): ToolSpec<TranscriptSearchInput> => ({
  description,
  input: z.object({
    query: z.string().min(1).describe(queryDescription),
  }) satisfies ToolInputSchema<TranscriptSearchInput>,
  execute: async (input, ctx) => {
    if (ctx.transcripts === undefined)
      return err(
        new NotFoundError(
          "There are no past transcripts to search: bettermemory has no transcript source.",
        ),
      );
    const found = await ctx.transcripts.search(input.query, {
      limit,
      fuzzy: !semantic,
      semantic,
      pastSessionsOnly: true,
    });
    if (!found.ok) return found;
    if (found.value.length === 0)
      return ok(`No messages from past sessions match "${input.query}".`);
    const terms = input.query.toLowerCase().split(/\s+/u).filter(Boolean);
    return ok(
      JSON.stringify(
        found.value.map(({ sessionId, message }) => {
          const firstMatch = [
            ...message.text.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu),
          ].find(([word]) =>
            terms.some(
              (term) =>
                word.startsWith(term) ||
                editDistance(word, term) <=
                  Math.round(term.length * fuzzyFraction),
            ),
          )?.index;
          const start =
            firstMatch === undefined ? 0 : Math.max(0, firstMatch - leadChars);
          const end = start + excerptChars;
          return {
            sessionId,
            messageId: message.id,
            role: message.role,
            at: message.at ?? null,
            excerpt: `${start > 0 ? "..." : ""}${message.text.slice(start, end)}${end < message.text.length ? "..." : ""}`,
          };
        }),
        null,
        2,
      ),
    );
  },
});
