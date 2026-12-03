export const editDistance = (from: string, to: string): number =>
  [...from]
    .reduce(
      (previous, fromChar, row) =>
        [...to].reduce(
          (current, toChar, column) => [
            ...current,
            Math.min(
              (previous[column + 1] ?? 0) + 1,
              (current[column] ?? 0) + 1,
              (previous[column] ?? 0) + (fromChar === toChar ? 0 : 1),
            ),
          ],
          [row + 1],
        ),
      Array.from({ length: to.length + 1 }, (_, column) => column),
    )
    .at(-1) ?? 0;
