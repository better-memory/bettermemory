import { definePlugin, type Plugin } from "../../../core/define-plugin.ts";
import { agentsSection } from "../_utils/agents-section.ts";
import memoryRecall from "../upstream/prompts/memory-recall.md";

const agentsMemoryText = [
  agentsSection("## Session Startup"),
  agentsSection("## Memory"),
].join("\n\n");

export const memoryGuidance = (): Plugin =>
  definePlugin({
    id: "memoryGuidance",
    hooks: {
      sessionStart: () => [
        { id: "memoryGuidance.agents", priority: 100, text: agentsMemoryText },
        {
          id: "memoryGuidance.recall",
          priority: 40,
          text: memoryRecall.slice(0, -1),
        },
      ],
    },
  });
