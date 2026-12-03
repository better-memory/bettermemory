const EM_DASH = /\u2014/g;

export const noEmDash = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Bans the em dash character anywhere in source.",
    },
    schema: [],
    messages: {
      emDash:
        "Use a comma, colon, period or parentheses instead of an em dash. Data that needs the character uses the \\u2014 escape.",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode();
    return {
      Program() {
        sourceCode.lines.forEach((text, index) => {
          for (const { index: column } of text.matchAll(EM_DASH)) {
            context.report({
              loc: {
                start: { line: index + 1, column },
                end: { line: index + 1, column: column + 1 },
              },
              messageId: "emDash",
            });
          }
        });
      },
    };
  },
};
