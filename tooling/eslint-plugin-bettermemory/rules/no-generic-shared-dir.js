const BANNED_DIR = /\/(?:lib|utils|helpers|shared|common)\//;
const BANNED_FILE = /\/(?:utils|helpers)\.tsx?$/;

export const noGenericSharedDir = {
  meta: {
    type: "problem",
    docs: {
      description:
        "No generic lib/utils/helpers dirs or utils.ts/helpers.ts. Co-locate in _utils/.",
    },
    schema: [],
    messages: {
      genericDir:
        "Generic shared dirs and files are banned. Move this next to the code that uses it, or into that folder's `_utils/`.",
    },
  },
  create(context) {
    return {
      Program(node) {
        const file = context.filename.replace(/\\/g, "/");
        const underSrc = file.indexOf("/src/");
        if (
          (underSrc !== -1 && BANNED_DIR.test(file.slice(underSrc + 4))) ||
          BANNED_FILE.test(file)
        )
          context.report({ node, messageId: "genericDir" });
      },
    };
  },
};
