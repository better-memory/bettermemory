export const noTypesFile = {
  meta: {
    type: "problem",
    docs: {
      description:
        "No types.ts / *.types.ts files. Infer from the source instead.",
    },
    schema: [],
    messages: {
      noTypesFile:
        "No types.ts files. Declare each type next to the code that produces it, or infer it from its source (`ReturnType<typeof x>`).",
    },
  },
  create(context) {
    return {
      Program(node) {
        const file = context.filename.replace(/\\/g, "/");
        if (/(^|\/)types\.tsx?$/.test(file) || /\.types\.tsx?$/.test(file)) {
          context.report({ node, messageId: "noTypesFile" });
        }
      },
    };
  },
};
