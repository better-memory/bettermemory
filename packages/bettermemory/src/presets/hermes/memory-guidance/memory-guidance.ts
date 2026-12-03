import { definePlugin, type Plugin } from "../../../core/define-plugin.ts";
import { upstream } from "../_utils/upstream.ts";

export const memoryGuidance = (): Plugin =>
  definePlugin({
    id: "memoryGuidance",
    preset: "hermes",
    hooks: {
      sessionStart: () => [
        { id: "memoryGuidance", text: upstream.memoryGuidance },
      ],
    },
  });
