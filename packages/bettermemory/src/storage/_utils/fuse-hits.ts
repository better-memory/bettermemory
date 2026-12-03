import { type Hit } from "../index-store.ts";

const rrfOffset = 60;

export const fuseHits = (rankings: Hit[][], limit: number): Hit[] => {
  if (rankings.length < 2) return (rankings[0] ?? []).slice(0, limit);
  const fused = new Map<string, number>();
  for (const ranked of rankings)
    ranked.forEach(({ id }, rank) =>
      fused.set(id, (fused.get(id) ?? 0) + 1 / (rrfOffset + rank + 1)),
    );
  return [...fused]
    .map(([id, score]) => ({ id, score }))
    .toSorted((a, b) => b.score - a.score)
    .slice(0, limit);
};
