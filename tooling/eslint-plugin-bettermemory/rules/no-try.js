export const noTry = {
  meta: {
    type: "problem",
    docs: {
      description: "No try/catch. Wrap with fromPromise and return the error.",
    },
    schema: [],
    messages: {
      noTry:
        "No try/catch. Wrap the call with fromPromise(...) or fromThrowable(...) and return the Result; check `if (!r.ok) return r;`.",
    },
  },
  create(context) {
    return {
      TryStatement(node) {
        context.report({ node, messageId: "noTry" });
      },
    };
  },
};
