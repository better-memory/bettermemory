import { dirname, join, relative, resolve } from "node:path";

import {
  exceptionsSchema,
  fileExceptions,
  staleExceptionMessage,
} from "./_utils/file-exceptions.js";
import { mockedSpecifier } from "./_utils/mocked-specifier.js";

// Relative paths and `~/` resolve inside `root`; the published package name is ours too.
const OWN = /^(\.|~\/|@bettermemory\/core(\/|$))/;

const asAlias = (context, specifier, root) =>
  specifier.startsWith(".")
    ? `~/${relative(
        join(context.cwd, root),
        resolve(dirname(context.filename), specifier),
      )
        .split("\\")
        .join("/")}`.replace(/\.(js|ts|tsx)$/, "")
    : specifier;

const isSeam = (target, seams) =>
  seams.some((seam) =>
    seam.endsWith("/**")
      ? target === seam.slice(0, -3) || target.startsWith(seam.slice(0, -2))
      : target === seam,
  );

export const noMockOwnModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Tests fake only external services (LLM APIs), never our own modules.",
    },
    schema: [
      {
        type: "object",
        properties: {
          root: { type: "string" },
          seams: { type: "array", items: { type: "string" } },
          exceptions: exceptionsSchema,
        },
        additionalProperties: false,
      },
    ],
    messages: {
      mockOwnModule:
        "Don't mock our own module `{{module}}`: run the real code and fake only the external service it reaches (aimock for LLM APIs, inMemory storage for storage). A new seam is a reviewed edit to the `seams` list in oxlint.config.ts.",
      staleException: staleExceptionMessage,
    },
  },
  create(context) {
    const options = context.options[0] ?? {};
    const found = fileExceptions(context, options.exceptions);
    return {
      CallExpression(node) {
        const specifier = mockedSpecifier(node);
        if (!specifier) return;
        if (!OWN.test(specifier)) return;
        const target = asAlias(
          context,
          specifier,
          options.root ?? "packages/bettermemory/src",
        );
        if (!isSeam(target, options.seams ?? []))
          found.report({
            node,
            messageId: "mockOwnModule",
            data: { module: target },
          });
      },
      "Program:exit": found["Program:exit"],
    };
  },
};
