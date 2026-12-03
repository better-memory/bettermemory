import { describe, expect, it } from "vitest";

import { betterMemory } from "../../../core/better-memory.ts";
import { inMemory } from "../../../storage/in-memory/create-in-memory-storage.ts";
import memoryRecall from "../upstream/prompts/memory-recall.md";
import agentsTemplate from "../upstream/templates/AGENTS.md";
import { memoryGuidance } from "./memory-guidance.ts";

const upstreamSection = (heading: string, next: string) =>
  agentsTemplate
    .slice(agentsTemplate.indexOf(heading), agentsTemplate.indexOf(next))
    .trimEnd();

const context = () =>
  betterMemory({ storage: inMemory(), plugins: [memoryGuidance()] })
    .session({ sessionId: "s1" })
    .sessionStart();

describe("openclaw.memoryGuidance", () => {
  it("injects AGENTS.md's memory sections, changed only where a line now names a bettermemory tool, then Memory Recall", async () => {
    const upstream = [
      upstreamSection("## Session Startup\n", "## Session Ownership"),
      upstreamSection("## Memory\n", "## Group Chats"),
    ].join("\n\n");
    const [agentsPart, recallPart] = (await context()).split(
      "\n\n## Memory Recall\n",
    );
    expect(`## Memory Recall\n${recallPart}`).toBe(memoryRecall.slice(0, -1));
    const ours = (agentsPart ?? "").split("\n");
    const theirs = upstream.split("\n");
    expect(ours).toHaveLength(theirs.length);
    const changed = ours.filter((line, at) => line !== theirs[at]);
    expect(changed).toHaveLength(5);
    for (const line of changed)
      expect(line).toMatch(
        /`(memory_get|memory_append|update_memory|update_user)`/,
      );
    expect(await context()).not.toContain("## Group Chats");
    expect(await context()).not.toContain("## Red Lines");
  });
});
