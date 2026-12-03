export const cosineSimilarity = (query: number[], stored: number[]): number => {
  const dot = query.reduce(
    (sum, value, at) => sum + value * (stored[at] ?? 0),
    0,
  );
  return dot / (Math.hypot(...query) * Math.hypot(...stored) || 1);
};
