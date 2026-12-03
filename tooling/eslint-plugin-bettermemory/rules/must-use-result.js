import { ESLintUtils } from "@typescript-eslint/utils";

const hasResultBrand = (type) => {
  const parts = type.isUnion?.() ? type.types : [type];
  return parts.some((t) => t.getProperty?.("_resultBrand"));
};

const unwrapPromise = (checker, type) => {
  const awaited = checker.getAwaitedType?.(type);
  return awaited ?? type;
};

export const mustUseResult = {
  meta: {
    type: "problem",
    docs: {
      description:
        "A Result must be consumed (returned, assigned, destructured, or voided).",
    },
    schema: [],
    messages: {
      mustUse:
        "This Result is ignored. Assign it and handle the error (`if (!r.ok) return r;`), return it, or `void` it if dropping the error is intended.",
    },
  },
  create(context) {
    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();

    return {
      ExpressionStatement(node) {
        const inner =
          node.expression.type === "AwaitExpression"
            ? node.expression.argument
            : node.expression;
        if (inner.type !== "CallExpression") return;

        const raw = services.getTypeAtLocation(inner);
        const type = unwrapPromise(checker, raw);
        if (hasResultBrand(type)) {
          context.report({ node, messageId: "mustUse" });
        }
      },
    };
  },
};
