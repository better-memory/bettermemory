import { definePlugin, type Plugin } from "../../../core/define-plugin.ts";
import { fill } from "./fill.ts";
import { parseEntries } from "./parse-entries.ts";
import { stores, type Target } from "./stores.ts";
import { upstream } from "./upstream.ts";
import { usagePercent } from "./usage-percent.ts";

export const entryFile = (target: Target): Plugin => {
  const { pluginId, path, limit, title } = stores[target];
  return definePlugin({
    id: pluginId,
    preset: "hermes",
    hooks: {
      sessionStart: async (ctx) => {
        if (ctx.session.visibility === "shared") return [];
        const stored = await ctx.files.read(path);
        if (!stored.ok) {
          ctx.log.warn(
            `bettermemory could not read ${path}: ${stored.error.message}`,
          );
          return [];
        }
        const entries = parseEntries(stored.value?.text ?? "");
        if (entries.length === 0) return [];
        const content = entries.join(upstream.entryDelimiter);
        return [
          {
            id: path,
            text: fill(upstream.blockTemplate, {
              "{sep}": upstream.blockSeparator,
              "{title}": title,
              "{self._usage_pct(target, len(content))}": usagePercent(
                content.length,
                limit,
              ),
              "{content}": content,
            }),
          },
        ];
      },
    },
  });
};
