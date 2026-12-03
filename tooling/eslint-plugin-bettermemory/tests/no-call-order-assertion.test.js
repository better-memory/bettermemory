import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "./_setup.js";
import { noCallOrderAssertion } from "../rules/no-call-order-assertion.js";

const ruleTester = new RuleTester({ languageOptions: { parser: tsParser } });
const filename = "/src/a.test.ts";
const listed = { exceptions: [{ file: "src/a.test.ts", reason: "not yet" }] };
const order =
  "expect(a.mock.invocationCallOrder[0]).toBeLessThan(b.mock.invocationCallOrder[0]);";

ruleTester.run("no-call-order-assertion", noCallOrderAssertion, {
  valid: [
    { code: "expect(a).toHaveBeenCalledOnce();", filename },
    { code: order, filename, options: [listed] },
  ],
  invalid: [
    {
      code: order,
      filename,
      errors: [{ messageId: "callOrder" }, { messageId: "callOrder" }],
    },
    {
      code: "expect(a).toHaveBeenCalled();",
      filename,
      options: [listed],
      errors: [{ messageId: "staleException" }],
    },
  ],
});
