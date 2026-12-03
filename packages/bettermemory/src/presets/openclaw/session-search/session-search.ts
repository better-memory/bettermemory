import { z } from "zod";

import {
  definePlugin,
  type Plugin,
  type ToolInputSchema,
} from "../../../core/define-plugin.ts";
import { NotFoundError } from "../../../core/result/errors.ts";
import { err, ok } from "../../../core/result/result.ts";
import { type Scope } from "../../../core/scope/scope-path.ts";
import limits from "../upstream/limits.json" with { type: "json" };
import sessionsSearchDescription from "../upstream/prompts/sessions-search.description.md";
import sessionsSearchParams from "../upstream/prompts/sessions-search.param-descriptions.json" with { type: "json" };

export interface SessionSearchOptions {
  scope?: Scope;
}

export interface SessionsSearchInput {
  query: string;
  sessionKey?: string | undefined;
  limit?: number | undefined;
}

const { defaultLimit, maxLimit, maxQueryChars, snippetMaxChars } =
  limits.sessionsSearch;

const input: ToolInputSchema<SessionsSearchInput> = z
  .object({
    query: z
      .string()
      .min(1)
      .max(maxQueryChars.value)
      .describe(sessionsSearchParams.query),
    sessionKey: z.string().optional(),
    limit: z
      .int()
      .min(1)
      .max(maxLimit.value)
      .optional()
      .describe(
        sessionsSearchParams.limit
          .replace("${SESSIONS_SEARCH_MAX_LIMIT}", () => String(maxLimit.value))
          .replace("${SESSIONS_SEARCH_DEFAULT_LIMIT}", () =>
            String(defaultLimit.value),
          ),
      ),
  })
  .strict();

export const sessionSearch = (
  options: SessionSearchOptions = {},
): Plugin<{ sessions_search: SessionsSearchInput }> =>
  definePlugin({
    id: "sessionSearch",
    scope: options.scope ?? "user",
    requires: ["transcripts"],
    tools: {
      sessions_search: {
        description: sessionsSearchDescription.slice(0, -1),
        input,
        execute: async (request, ctx) => {
          if (ctx.transcripts === undefined)
            return err(
              new NotFoundError(
                "There are no past sessions to search: bettermemory has no transcript source.",
              ),
            );
          const limit = request.limit ?? defaultLimit.value;
          const found = await ctx.transcripts.search(request.query, {
            limit,
            ...(request.sessionKey === undefined
              ? {}
              : { sessionId: request.sessionKey }),
          });
          if (!found.ok) return found;
          const terms = request.query
            .toLowerCase()
            .split(/\s+/u)
            .filter(Boolean);
          const results = found.value
            .filter(({ message }) => message.role !== "tool")
            .map(({ sessionId, message }) => {
              const lower = message.text.toLowerCase();
              const first = Math.min(
                ...terms
                  .map((term) => lower.indexOf(term))
                  .filter((at) => at >= 0),
              );
              const start = Number.isFinite(first)
                ? Math.max(
                    0,
                    Math.min(
                      first - snippetMaxChars.value / 4,
                      message.text.length - snippetMaxChars.value,
                    ),
                  )
                : 0;
              return {
                sessionKey: sessionId,
                sessionId,
                messageId: message.id,
                role: message.role,
                timestamp: message.at ?? null,
                snippet: message.text.slice(
                  start,
                  start + snippetMaxChars.value,
                ),
              };
            });
          return ok(JSON.stringify({ results }));
        },
      },
    },
  });
