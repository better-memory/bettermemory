export const noThrow = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Never throw. Return a Result with a tagged error; throw only at the edges.",
    },
    schema: [],
    messages: {
      noThrow:
        "Don't throw. Return `err(new SomeTaggedError(...))` as a Result. Throwing is only for bugs and the edges (betterMemory() config errors, adapters handing errors to their SDK).",
    },
  },
  create(context) {
    return {
      ThrowStatement(node) {
        context.report({ node, messageId: "noThrow" });
      },
    };
  },
};
