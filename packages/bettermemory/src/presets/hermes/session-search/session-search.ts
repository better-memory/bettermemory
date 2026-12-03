import { z } from "zod";

import {
  definePlugin,
  type Plugin,
  type ScopedTranscripts,
  type ToolError,
  type ToolInputSchema,
} from "../../../core/define-plugin.ts";
import {
  InvalidInputError,
  NotFoundError,
} from "../../../core/result/errors.ts";
import { err, ok, type Result } from "../../../core/result/result.ts";
import { type Message } from "../../../transcripts/transcript-source.ts";
import { fill } from "../_utils/fill.ts";
import { upstream } from "../_utils/upstream.ts";

export interface SessionSearchInput {
  query?: string | undefined;
  limit?: number | undefined;
  sort?: "newest" | "oldest" | undefined;
  detail?: "adaptive" | "full" | undefined;
  after?: string | undefined;
  before?: string | undefined;
  exclude_session_ids?: string[] | undefined;
  session_id?: string | undefined;
  around_message_id?: number | undefined;
  window?: number | undefined;
  role_filter?: string | undefined;
  profile?: string | undefined;
}

const sessionSearchInput: z.ZodType<SessionSearchInput> = z.object({
  query: z.string().optional(),
  limit: z.int().optional(),
  sort: z.enum(["newest", "oldest"]).optional(),
  detail: z.enum(["adaptive", "full"]).optional(),
  after: z.string().optional(),
  before: z.string().optional(),
  exclude_session_ids: z.array(z.string()).optional(),
  session_id: z.string().optional(),
  around_message_id: z.int().optional(),
  window: z.int().optional(),
  role_filter: z.string().optional(),
  profile: z.string().optional(),
});

const input: ToolInputSchema<SessionSearchInput> = {
  "~standard": {
    ...sessionSearchInput["~standard"],
    jsonSchema: {
      input: () => upstream.sessionSearchSchema.parameters,
      output: () => upstream.sessionSearchSchema.parameters,
    },
  },
};

const limits = upstream.sessionSearch;

const clamp = (
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
) => Math.min(max, Math.max(min, value ?? fallback));

const view = (message: Message, index: number) => ({
  id: index + 1,
  role: message.role,
  content: message.text.slice(0, limits.readMaxContent),
  timestamp: message.at ?? null,
});

const around = (messages: Message[], index: number, window: number) => {
  const start = Math.max(0, index - window);
  const end = Math.min(messages.length, index + window + 1);
  return {
    messages: messages
      .slice(start, end)
      .map((message, at) => view(message, start + at)),
    messages_before: start,
    messages_after: messages.length - end,
  };
};

const searchSession = async (
  transcripts: ScopedTranscripts,
  sessionId: string,
  roles: Set<string>,
  { query, around_message_id, window }: SessionSearchInput,
): Promise<Result<string, ToolError>> => {
  const read = await transcripts.getMessages(sessionId);
  if (!read.ok) return read;
  const messages = read.value;
  if (around_message_id !== undefined) {
    const index = around_message_id - 1;
    if (messages[index] === undefined)
      return err(
        new NotFoundError(
          `Session "${sessionId}" has no message ${around_message_id}. Its messages are numbered 1 to ${messages.length}.`,
        ),
      );
    const size = clamp(
      window,
      limits.scrollWindowDefault,
      limits.scrollWindowMin,
      limits.scrollWindowMax,
    );
    return ok(
      JSON.stringify({
        success: true,
        session_id: sessionId,
        around_message_id,
        window: size,
        ...around(messages, index, size),
      }),
    );
  }
  if (query === undefined || query.trim() === "") {
    const { readHead: head, readTail: tail } = limits;
    const truncated = messages.length > head + tail;
    const shown = messages.map(view);
    return ok(
      JSON.stringify({
        success: true,
        session_id: sessionId,
        message_count: messages.length,
        truncated,
        messages: truncated
          ? [...shown.slice(0, head), ...shown.slice(-tail)]
          : shown,
        ...(truncated
          ? {
              message: fill(limits.readTruncated, {
                "{total}": String(messages.length),
                "{head}": String(head),
                "{tail}": String(tail),
              }),
            }
          : {}),
      }),
    );
  }
  const terms = query.toLowerCase().split(/\s+/u).filter(Boolean);
  const inSession = messages
    .map((message, index) => ({
      message,
      index,
      score: terms.filter((term) => message.text.toLowerCase().includes(term))
        .length,
    }))
    .filter(({ message, score }) => score > 0 && roles.has(message.role))
    .toSorted((a, b) => b.score - a.score || a.index - b.index)
    .map(({ message, index }) => view(message, index));
  return ok(
    JSON.stringify({
      success: true,
      session_id: sessionId,
      query,
      count: inSession.length,
      matches: inSession,
    }),
  );
};

const discover = async (
  transcripts: ScopedTranscripts,
  roles: Set<string>,
  { query = "", limit, detail, exclude_session_ids = [] }: SessionSearchInput,
): Promise<Result<string, ToolError>> => {
  const found = await transcripts.search(query, {
    limit: limits.discoverScanLimit,
    pastSessionsOnly: true,
  });
  if (!found.ok) return found;
  const excluded = new Set(
    exclude_session_ids.slice(0, limits.excludeSessionIdsCap),
  );
  const bestHits = [
    ...Map.groupBy(
      found.value.filter(
        (hit) => roles.has(hit.message.role) && !excluded.has(hit.sessionId),
      ),
      (hit) => hit.sessionId,
    ).values(),
  ]
    .slice(0, clamp(limit, limits.discoveryDefaultLimit, 1, limits.maxLimit))
    .flatMap(([best]) => (best === undefined ? [] : [best]));
  const reads = await Promise.all(
    bestHits.map(async (hit) => {
      const read = await transcripts.getMessages(hit.sessionId);
      return read.ok ? ok({ hit, messages: read.value }) : read;
    }),
  );
  for (const read of reads) if (!read.ok) return read;
  const results = reads.flatMap((read, rank) => {
    if (!read.ok) return [];
    const { hit, messages } = read.value;
    const index = messages.findIndex(({ id }) => id === hit.message.id);
    if (index < 0) return [];
    const full = detail === "full" || rank === 0;
    return [
      {
        session_id: hit.sessionId,
        when: messages[0]?.at ?? null,
        match_message_id: index + 1,
        ...around(messages, index, full ? limits.scrollWindowDefault : 0),
      },
    ];
  });
  return ok(
    JSON.stringify({
      success: true,
      query,
      count: results.length,
      results,
    }),
  );
};

const unsupported = ["after", "before", "profile"] as const;

export const sessionSearch = (): Plugin<{
  session_search: SessionSearchInput;
}> =>
  definePlugin<{ session_search: SessionSearchInput }>({
    id: "sessionSearch",
    preset: "hermes",
    requires: ["transcripts"],
    tools: {
      session_search: {
        description: upstream.sessionSearchSchema.description,
        input,
        execute: (args, ctx) => {
          const { transcripts } = ctx;
          if (transcripts === undefined)
            return err(
              new NotFoundError(
                "There are no past sessions to search: bettermemory has no transcript source.",
              ),
            );
          const given = unsupported.filter((key) => args[key] !== undefined);
          if (given.length > 0)
            return err(
              new InvalidInputError(
                `session_search here does not support ${given.join(", ")}. Call it again without ${given.length > 1 ? "them" : "it"}.`,
              ),
            );
          const roles = new Set(
            (args.role_filter ?? "user,assistant")
              .split(",")
              .map((role) => role.trim()),
          );
          if (args.session_id !== undefined)
            return searchSession(transcripts, args.session_id, roles, args);
          if (args.query === undefined || args.query.trim() === "")
            return err(
              new InvalidInputError(
                "session_search here cannot browse recent sessions. Pass a query to search past sessions, or a session_id to read one.",
              ),
            );
          return discover(transcripts, roles, args);
        },
      },
    },
    hooks: {
      sessionStart: () => [
        { id: "sessionSearch", text: upstream.sessionSearchGuidance },
      ],
    },
  });
