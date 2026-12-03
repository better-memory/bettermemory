import { definePlugin, type Plugin } from "../../../core/define-plugin.ts";
import { upstream } from "../_utils/upstream.ts";

export const soulFile = (): Plugin =>
  definePlugin({
    id: "soulFile",
    preset: "hermes",
    hooks: {
      sessionStart: async (ctx) => {
        const stored = await ctx.files.read("SOUL.md");
        if (!stored.ok)
          ctx.log.warn(
            `bettermemory could not read SOUL.md: ${stored.error.message}`,
          );
        const soul = stored.ok
          ? (stored.value?.text ?? "").replace(/^\ufeff/, "").trim()
          : "";
        return [
          {
            id: "SOUL.md",
            text: soul === "" ? upstream.defaultIdentity : soul,
          },
        ];
      },
    },
  });
