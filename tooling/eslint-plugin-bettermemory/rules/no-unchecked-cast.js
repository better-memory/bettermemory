import { ESLintUtils } from "@typescript-eslint/utils";

const FLAGS_ANY_OR_UNKNOWN = 1 | 2;

export const noUncheckedCast = {
  meta: {
    type: "problem",
    docs: {
      description: "Ban casting an `unknown`/`any` value to a specific type.",
    },
    schema: [],
    messages: {
      unchecked:
        "This casts an unchecked `{{from}}` value to `{{to}}`. Check the shape instead: parse it with a Standard Schema or narrow it with a type guard.",
    },
  },
  create(context) {
    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();
    const check = (node) => {
      const target = node.typeAnnotation;
      if (target.type === "TSUnknownKeyword" || target.type === "TSAnyKeyword")
        return;
      if (target.type === "TSTypeReference" && target.typeName.name === "const")
        return;
      const from = services.getTypeAtLocation(node.expression);
      if ((from.flags & FLAGS_ANY_OR_UNKNOWN) === 0) return;
      context.report({
        node,
        messageId: "unchecked",
        data: {
          from: checker.typeToString(from),
          to: context.sourceCode.getText(target).slice(0, 60),
        },
      });
    };
    return { TSAsExpression: check, TSTypeAssertion: check };
  },
};
