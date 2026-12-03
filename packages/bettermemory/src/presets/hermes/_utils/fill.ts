export const fill = (
  template: string,
  values: Record<string, string>,
): string =>
  template.replace(
    new RegExp(
      Object.keys(values)
        .map((placeholder) =>
          placeholder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        )
        .join("|"),
      "g",
    ),
    (placeholder) => values[placeholder] ?? placeholder,
  );
