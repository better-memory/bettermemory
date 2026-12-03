import { fill } from "./fill.ts";
import { upstream } from "./upstream.ts";

export const usagePercent = (current: number, limit: number): string =>
  fill(upstream.usageTemplate, {
    "{min(100, int((current / limit) * 100)) if limit > 0 else 0}": String(
      limit > 0 ? Math.min(100, Math.floor((current / limit) * 100)) : 0,
    ),
    "{current:,}": current.toLocaleString("en-US"),
    "{limit:,}": limit.toLocaleString("en-US"),
  });
