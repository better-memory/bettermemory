// The module a `vi.mock("x", …)` / `vi.doMock("x", …)` call replaces, or undefined for any other call.
export const mockedSpecifier = (node) => {
  const { callee } = node;
  const arg = node.arguments[0];
  if (
    callee.type !== "MemberExpression" ||
    callee.object.type !== "Identifier" ||
    callee.object.name !== "vi" ||
    callee.property.type !== "Identifier" ||
    !["mock", "doMock"].includes(callee.property.name)
  )
    return undefined;
  if (arg?.type === "Literal" && typeof arg.value === "string")
    return arg.value;
  if (arg?.type === "TemplateLiteral" && arg.expressions.length === 0)
    return arg.quasis[0].value.cooked;
  return undefined;
};
