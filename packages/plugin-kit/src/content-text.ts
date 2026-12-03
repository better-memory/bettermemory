export const contentText = (
  content: string | ReadonlyArray<{ type: string; text?: unknown }>,
): string =>
  typeof content === "string"
    ? content
    : content
        .flatMap((block) =>
          block.type === "text" && typeof block.text === "string"
            ? [block.text]
            : [],
        )
        .join("\n");
