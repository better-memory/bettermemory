export const noLet = {
  meta: {
    type: "problem",
    docs: {
      description:
        "No `let`. Use const + subfunctions that return value-or-error.",
    },
    schema: [],
    messages: {
      noLet:
        "No `let`. Use `const` with a ternary, an early return, or a function that returns the value (or a Result).",
    },
  },
  create(context) {
    return {
      VariableDeclaration(node) {
        if (node.kind === "let") context.report({ node, messageId: "noLet" });
      },
    };
  },
};
