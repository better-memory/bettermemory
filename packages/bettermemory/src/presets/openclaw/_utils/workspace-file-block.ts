import { type HookContext } from "../../../core/define-plugin.ts";
import fileHeading from "../upstream/prompts/project-context-file-heading.md";
import { trimBootstrapContent } from "./trim-bootstrap-content.ts";

export interface WorkspaceFile {
  path: string;
  template?: string;
  maxChars: number;
  framing?: string;
}

export const workspaceFileBlock = async (
  ctx: HookContext,
  file: WorkspaceFile,
): Promise<string> => {
  const stored = await ctx.files.read(file.path);
  if (!stored.ok) {
    ctx.log.warn(
      `bettermemory could not read ${file.path}: ${stored.error.message}`,
    );
    return "";
  }
  const text = trimBootstrapContent(
    stored.value?.text ?? file.template ?? "",
    file.path,
    file.maxChars,
  );
  if (text === "") return "";
  return [
    ...(file.framing === undefined ? [] : [file.framing, ""]),
    fileHeading.slice(0, -1).replace("${file.path}", () => file.path),
    "",
    text,
  ].join("\n");
};
