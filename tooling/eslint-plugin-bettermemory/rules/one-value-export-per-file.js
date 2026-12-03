export const oneValueExportPerFile = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Exactly one value export per file, named after it. Types and re-exports don't count.",
    },
    schema: [],
    messages: {
      tooMany:
        "Only one value export per file. Move this export into its own file named after it (`fit-budget.ts` exports `fitBudget`).",
    },
  },
  create(context) {
    const exports = [];

    const countNamed = (node) => {
      if (node.exportKind === "type" || node.source) return;
      if (node.declaration) {
        if (
          node.declaration.type === "TSTypeAliasDeclaration" ||
          node.declaration.type === "TSInterfaceDeclaration"
        ) {
          return;
        }
        if (node.declaration.type === "VariableDeclaration") {
          for (const d of node.declaration.declarations) exports.push(d);
          return;
        }
        exports.push(node.declaration);
        return;
      }
      for (const spec of node.specifiers) {
        if (spec.exportKind !== "type") exports.push(spec);
      }
    };

    return {
      ExportNamedDeclaration: countNamed,
      ExportDefaultDeclaration: (node) => exports.push(node),
      "Program:exit": () => {
        if (exports.length > 1) {
          for (const node of exports.slice(1)) {
            context.report({ node, messageId: "tooMany" });
          }
        }
      },
    };
  },
};
