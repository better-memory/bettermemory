import {
  exceptionsSchema,
  fileExceptions,
  staleExceptionMessage,
} from "./_utils/file-exceptions.js";

const bindingNames = (node) => {
  if (!node) return [];
  if (node.type === "Identifier") return [node];
  if (node.type === "AssignmentPattern") return bindingNames(node.left);
  if (node.type === "RestElement") return bindingNames(node.argument);
  if (node.type === "TSParameterProperty") return bindingNames(node.parameter);
  if (node.type === "ArrayPattern") return node.elements.flatMap(bindingNames);
  if (node.type === "ObjectPattern")
    return node.properties.flatMap((p) =>
      bindingNames(p.type === "RestElement" ? p : p.value),
    );
  return [];
};

export const noVagueName = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "A declared name says what the value is, using the canonical names in CONTRIBUTING.md.",
    },
    schema: [
      {
        type: "object",
        properties: {
          names: {
            type: "array",
            items: {
              oneOf: [
                { type: "string" },
                {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    use: { type: "string" },
                  },
                  required: ["name", "use"],
                  additionalProperties: false,
                },
              ],
            },
          },
          exceptions: exceptionsSchema,
        },
        required: ["names"],
        additionalProperties: false,
      },
    ],
    messages: {
      vagueName: "`{{name}}` is vague or a banned synonym. {{instead}}",
      staleException: staleExceptionMessage,
    },
  },
  create(context) {
    const banned = new Map(
      (context.options[0]?.names ?? []).map((entry) =>
        typeof entry === "string"
          ? [entry, undefined]
          : [entry.name, entry.use],
      ),
    );
    const insteadOf = (name) => {
      const use = banned.get(name);
      return use
        ? `Use the canonical name \`${use}\` (CONTRIBUTING.md canonical names).`
        : "Name it after what the value is (`sessionTranscript`, `userProfileFile`), not what kind of thing it is.";
    };
    const found = fileExceptions(context, context.options[0]?.exceptions);
    const check = (nodes) =>
      nodes
        .filter((id) => banned.has(id.name))
        .forEach((id) =>
          found.report({
            node: id,
            messageId: "vagueName",
            data: { name: id.name, instead: insteadOf(id.name) },
          }),
        );
    const checkFunction = (node) =>
      check([...bindingNames(node.id), ...node.params.flatMap(bindingNames)]);
    return {
      VariableDeclarator: (node) => check(bindingNames(node.id)),
      FunctionDeclaration: checkFunction,
      FunctionExpression: checkFunction,
      ArrowFunctionExpression: checkFunction,
      CatchClause: (node) => check(bindingNames(node.param)),
      "Program:exit": found["Program:exit"],
    };
  },
};
