import {
  exceptionsSchema,
  fileExceptions,
  staleExceptionMessage,
} from "./_utils/file-exceptions.js";

export const noCallOrderAssertion = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Tests don't assert the order of internal calls (`mock.invocationCallOrder`).",
    },
    schema: [
      {
        type: "object",
        properties: { exceptions: exceptionsSchema },
        additionalProperties: false,
      },
    ],
    messages: {
      callOrder:
        "Don't assert call order: it pins how the code works, not what it does. Assert the outcome a caller can see (rows, return value, request sent).",
      staleException: staleExceptionMessage,
    },
  },
  create(context) {
    const found = fileExceptions(context, context.options[0]?.exceptions);
    return {
      MemberExpression(node) {
        if (
          node.property.type === "Identifier" &&
          node.property.name === "invocationCallOrder"
        )
          found.report({ node, messageId: "callOrder" });
      },
      "Program:exit": found["Program:exit"],
    };
  },
};
