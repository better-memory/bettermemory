import { z } from "zod";

import { definePlugin, type Plugin } from "../../../core/define-plugin.ts";
import { NotFoundError } from "../../../core/result/errors.ts";
import { err, fromPromise, ok } from "../../../core/result/result.ts";
import { type Scope } from "../../../core/scope/scope-path.ts";
import { memoryToolDescription } from "../_utils/memory-tool-description.ts";
import { sliceUtf16Safe } from "../_utils/slice-utf16-safe.ts";
import { vendoredInput } from "../_utils/vendored-input.ts";
import limits from "../upstream/limits.json" with { type: "json" };
import memorySearchDescription from "../upstream/prompts/memory-search.description.md";
import memorySearchSchema from "../upstream/prompts/memory-search.schema.json" with { type: "json" };
import { syncMemoryIndex } from "./_utils/sync-memory-index.ts";

export interface MemorySearchOptions {
  scope?: Scope;
}

export interface MemorySearchInput {
  query: string;
  maxResults?: number | undefined;
  minScore?: number | undefined;
  corpus?: "memory" | "wiki" | "all" | "sessions" | undefined;
}

const collection = "openclaw-memory";
const { maxResults, minScore, hybrid, snippetMaxChars } = limits.memorySearch;

const validator: z.ZodType<MemorySearchInput, unknown> = z
  .object({
    query: z.string(),
    maxResults: z.int().min(1).optional(),
    max_results: z.int().min(1).optional(),
    limit: z.int().min(1).optional(),
    minScore: z.number().optional(),
    min_score: z.number().optional(),
    corpus: z.enum(["memory", "wiki", "all", "sessions"]).optional(),
  })
  .strict()
  .transform(({ max_results, limit, min_score, ...request }) => ({
    ...request,
    maxResults: request.maxResults ?? max_results ?? limit,
    minScore: request.minScore ?? min_score,
  }));

const input = vendoredInput(validator, memorySearchSchema);

export const memorySearch = (
  options: MemorySearchOptions = {},
): Plugin<{ memory_search: MemorySearchInput }> =>
  definePlugin({
    id: "memorySearch",
    scope: options.scope ?? "user",
    requires: ["fulltext"],
    tools: {
      memory_search: {
        description: memoryToolDescription(memorySearchDescription),
        input,
        execute: async (request, ctx) => {
          if (request.corpus === "wiki")
            return ok(JSON.stringify({ results: [] }));
          if (request.corpus === "sessions")
            return ok(
              JSON.stringify({
                results: [],
                disabled: true,
                warning:
                  "memory_search does not index session transcripts here. Search past sessions with sessions_search when it is available.",
              }),
            );
          const { index } = ctx;
          if (index === undefined)
            return err(
              new NotFoundError(
                "memory_search has no storage index to search.",
              ),
            );
          const embed = index.capabilities.vector ? ctx.embed : undefined;
          const synced = await syncMemoryIndex({
            files: ctx.files,
            index,
            collection,
            embed,
            log: ctx.log,
          });
          if (!synced.ok) return synced;
          const limit = request.maxResults ?? maxResults.value;
          const candidates = limit * hybrid.candidateMultiplier.value;
          const keyword = await index.search(collection, {
            text: request.query,
            limit: candidates,
          });
          if (!keyword.ok) return keyword;
          const embedded =
            embed === undefined
              ? ok(undefined)
              : await fromPromise(
                  embed([request.query]).then((vectors) => vectors[0]),
                  (cause) => cause,
                );
          if (!embedded.ok)
            ctx.log.warn(
              `bettermemory could not embed the memory_search query, so it searched by keyword only: ${String(embedded.error)}`,
            );
          const vector = embedded.ok ? embedded.value : undefined;
          const semantic =
            vector === undefined
              ? ok([])
              : await index.search(collection, { vector, limit: candidates });
          if (!semantic.ok) return semantic;
          const best = Math.max(0, ...keyword.value.map(({ score }) => score));
          const textScores = new Map(
            keyword.value.map(({ id, score }) => [
              id,
              best > 0 ? score / best : 0,
            ]),
          );
          const vectorScores = new Map(
            semantic.value.map(({ id, score }) => [id, Math.max(0, score)]),
          );
          const indexedIds = new Set(
            Object.values(synced.value).flatMap(({ ids }) => ids),
          );
          const threshold = Math.min(
            1,
            Math.max(0, request.minScore ?? minScore.value),
          );
          const located = [
            ...new Set([...textScores.keys(), ...vectorScores.keys()]),
          ]
            .map((id) => ({
              id,
              score:
                vector === undefined
                  ? (textScores.get(id) ?? 0)
                  : hybrid.vectorWeight.value * (vectorScores.get(id) ?? 0) +
                    hybrid.textWeight.value * (textScores.get(id) ?? 0),
            }))
            .filter(
              ({ id, score }) =>
                score >= threshold &&
                indexedIds.has(id) &&
                !(
                  ctx.session.visibility === "shared" &&
                  id.startsWith("MEMORY.md#")
                ),
            )
            .toSorted((a, b) => b.score - a.score)
            .slice(0, limit)
            .flatMap(({ id, score }) => {
              const [, path, start, end] =
                /^(.+)#L(\d+)-L(\d+)$/u.exec(id) ?? [];
              return path === undefined
                ? []
                : [
                    {
                      path,
                      startLine: Number(start),
                      endLine: Number(end),
                      score,
                    },
                  ];
            });
          const reads = new Map(
            await Promise.all(
              [...new Set(located.map(({ path }) => path))].map(
                async (path) => [path, await ctx.files.read(path)] as const,
              ),
            ),
          );
          const results = located.flatMap(
            ({ path, startLine, endLine, score }) => {
              const read = reads.get(path);
              if (read?.ok !== true || read.value === null) return [];
              const snippet = read.value.text
                .split("\n")
                .slice(startLine - 1, endLine)
                .join("\n");
              return [
                {
                  path,
                  startLine,
                  endLine,
                  score: Math.round(score * 1000) / 1000,
                  snippet: sliceUtf16Safe(snippet, 0, snippetMaxChars.value),
                  source: "memory",
                  citation: `${path}#L${startLine}-L${endLine}`,
                },
              ];
            },
          );
          return ok(
            JSON.stringify({
              results,
              mode: vector === undefined ? "keyword" : "hybrid",
            }),
          );
        },
      },
    },
    hooks: {
      turnEnd: async (ctx) => {
        if (ctx.index === undefined) return;
        const synced = await syncMemoryIndex({
          files: ctx.files,
          index: ctx.index,
          collection,
          embed: ctx.index.capabilities.vector ? ctx.embed : undefined,
          log: ctx.log,
        });
        if (!synced.ok)
          ctx.log.warn(
            `bettermemory could not index the memory files after the turn: ${synced.error.message}`,
          );
      },
    },
  });
