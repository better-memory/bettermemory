const MAX_LINES = 3;

const isOwnLine = (sourceCode, comment) =>
  sourceCode.lines[comment.loc.start.line - 1]
    .slice(0, comment.loc.start.column)
    .trim() === "";

const toBlocks = (sourceCode) =>
  sourceCode.getAllComments().reduce((blocks, comment) => {
    const prev = blocks.at(-1);
    const joins =
      prev &&
      comment.type === "Line" &&
      prev.type === "Line" &&
      prev.ownLine &&
      isOwnLine(sourceCode, comment) &&
      prev.endLine === comment.loc.start.line - 1;
    if (joins) {
      prev.endLine = comment.loc.end.line;
      return blocks;
    }
    return [
      ...blocks,
      {
        type: comment.type,
        ownLine: isOwnLine(sourceCode, comment),
        loc: comment.loc,
        startLine: comment.loc.start.line,
        endLine: comment.loc.end.line,
      },
    ];
  }, []);

export const maxCommentLines = {
  meta: {
    type: "suggestion",
    docs: {
      description: `Comments may span at most ${MAX_LINES} lines.`,
    },
    schema: [],
    messages: {
      tooLong: `Comment spans {{lines}} lines (max ${MAX_LINES}). Keep only the non-obvious why, in plain words, or move the explanation into a well-named function or test.`,
    },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode();
    return {
      Program() {
        for (const block of toBlocks(sourceCode)) {
          const lines = block.endLine - block.startLine + 1;
          if (lines <= MAX_LINES) continue;
          context.report({
            loc: {
              start: block.loc.start,
              end: { line: block.endLine, column: 0 },
            },
            messageId: "tooLong",
            data: { lines },
          });
        }
      },
    };
  },
};
