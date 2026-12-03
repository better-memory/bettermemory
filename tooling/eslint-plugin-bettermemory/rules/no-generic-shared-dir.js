const BANNED_DIR = /\/src\/(?:.*\/)?(?:lib|utils|helpers|shared|common)\//;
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
        if (BANNED_DIR.test(file) || BANNED_FILE.test(file))
          context.report({ node, messageId: "genericDir" });
      },
    };
  },
};
