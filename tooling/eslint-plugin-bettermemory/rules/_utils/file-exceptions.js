import { relative } from "node:path";

export const exceptionsSchema = {
  type: "array",
  items: {
    type: "object",
    properties: {
      file: { type: "string" },
      reason: { type: "string", minLength: 1 },
    },
    required: ["file", "reason"],
    additionalProperties: false,
  },
};

export const staleExceptionMessage =
  "{{file}} is listed as an exception but no longer breaks this rule: remove it from the rule's `exceptions`.";

// A listed file's findings are dropped, and a listed file with none left is reported, so the list only shrinks.
export const fileExceptions = (context, exceptions = []) => {
  const file = relative(context.cwd, context.filename).split("\\").join("/");
  const excepted = exceptions.some((e) => e.file === file);
  const found = { count: 0 };
  return {
    report: (descriptor) => {
      found.count += 1;
      if (!excepted) context.report(descriptor);
    },
    "Program:exit": (node) => {
      if (excepted && found.count === 0)
        context.report({ node, messageId: "staleException", data: { file } });
    },
  };
};
