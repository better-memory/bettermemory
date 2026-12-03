import {
  exceptionsSchema,
  fileExceptions,
  staleExceptionMessage,
} from "./_utils/file-exceptions.js";

const isProcessEnv = (node) =>
  node?.type === "MemberExpression" &&
  node.object.type === "Identifier" &&
  node.object.name === "process" &&
  !node.computed &&
  node.property.name === "env";

const touchesEnv = (node) =>
  isProcessEnv(node) ||
  (node?.type === "MemberExpression" && isProcessEnv(node.object));

export const noProcessEnvWrite = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Tests change env vars only through vi.stubEnv, which vitest undoes after the test.",
    },
    schema: [
      {
        type: "object",
        properties: { exceptions: exceptionsSchema },
        additionalProperties: false,
      },
    ],
    messages: {
      envWrite:
        'Don\'t write `process.env` in a test: it leaks into the next test, and `= undefined` stores the string "undefined". Use vi.stubEnv (unstubEnvs restores it).',
      staleException: staleExceptionMessage,
    },
  },
  create(context) {
    const found = fileExceptions(context, context.options[0]?.exceptions);
    const report = (node) => found.report({ node, messageId: "envWrite" });
    return {
      AssignmentExpression(node) {
        if (touchesEnv(node.left)) report(node);
      },
      UnaryExpression(node) {
        if (node.operator === "delete" && touchesEnv(node.argument))
          report(node);
      },
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type === "MemberExpression" &&
          callee.object.type === "Identifier" &&
          callee.object.name === "Object" &&
          callee.property.type === "Identifier" &&
          callee.property.name === "assign" &&
          isProcessEnv(node.arguments[0])
        )
          report(node);
      },
      "Program:exit": found["Program:exit"],
    };
  },
};
