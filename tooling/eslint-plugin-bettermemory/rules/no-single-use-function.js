const FUNCTION_TYPES = new Set([
  "ArrowFunctionExpression",
  "FunctionExpression",
  "FunctionDeclaration",
]);

const functionOf = (node) => {
  if (node.type === "FunctionDeclaration" && node.id) {
    return { id: node.id, fn: node };
  }
  if (
    node.type === "VariableDeclarator" &&
    node.id.type === "Identifier" &&
    node.init &&
    FUNCTION_TYPES.has(node.init.type)
  ) {
    return { id: node.id, fn: node.init };
  }
  return null;
};

// The text between the braces of a block body, or the whole expression of an arrow body.
const bodyText = (sourceCode, fn) => {
  const text = sourceCode.text.slice(fn.body.range[0], fn.body.range[1]);
  return (fn.body.type === "BlockStatement" ? text.slice(1, -1) : text).trim();
};

const isExported = (node) => {
  const decl = node.type === "VariableDeclarator" ? node.parent : node;
  return (
    decl.parent?.type === "ExportNamedDeclaration" ||
    decl.parent?.type === "ExportDefaultDeclaration"
  );
};

const children = (node) =>
  Object.entries(node).flatMap(([key, child]) => {
    if (key === "parent") return [];
    if (Array.isArray(child))
      return child.filter((c) => c && typeof c.type === "string");
    return child && typeof child.type === "string" ? [child] : [];
  });

const returns = (node) => {
  if (node.type === "ReturnStatement") return [node];
  return children(node)
    .filter((c) => !FUNCTION_TYPES.has(c.type))
    .flatMap(returns);
};

// A `return` before the end exits the helper, not its caller, so it can't be pasted in.
const hasEarlyReturn = (fn) => {
  if (fn.body.type !== "BlockStatement") return false;
  const last = fn.body.body.at(-1);
  return returns(fn.body).some((r) => r !== last);
};

const isTypeGuard = (fn) =>
  fn.returnType?.typeAnnotation?.type === "TSTypePredicate";

// Passed as a value (a prop, an object member, a `useSyncExternalStore` subscribe), it can't be pasted in.
const isDirectCall = (ref) =>
  ref.identifier.parent?.type === "CallExpression" &&
  ref.identifier.parent.callee === ref.identifier;

const isTestFile = (filename) => /\.(test|spec)\.[jt]sx?$/.test(filename);

export const noSingleUseFunction = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Ban a short function used once in its own file; put its body where it is called.",
    },
    schema: [
      {
        type: "object",
        properties: {
          maxLines: { type: "integer", minimum: 1 },
          maxChars: { type: "integer", minimum: 1 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      singleUse:
        "`{{name}}` is {{lines}} line(s) and used once in this file. Inline it, or export it from its own file.",
    },
  },
  create(context) {
    const filename = context.filename;
    if (isTestFile(filename)) return {};
    const maxLines = context.options[0]?.maxLines ?? 3;
    const maxChars = context.options[0]?.maxChars ?? 150;

    const check = (node) => {
      const found = functionOf(node);
      if (!found || isExported(node)) return;
      if (hasEarlyReturn(found.fn) || isTypeGuard(found.fn)) return;
      const [variable] = context.sourceCode.getDeclaredVariables(node);
      if (!variable) return;
      const refs = variable.references.filter((ref) => !ref.init);
      if (refs.length !== 1 || !isDirectCall(refs[0])) return;
      const body = bodyText(context.sourceCode, found.fn);
      const lines = body.split("\n").length;
      if (lines > maxLines || body.length > maxChars) return;
      context.report({
        node: found.id,
        messageId: "singleUse",
        data: { name: found.id.name, lines: String(lines) },
      });
    };

    return { FunctionDeclaration: check, VariableDeclarator: check };
  },
};
