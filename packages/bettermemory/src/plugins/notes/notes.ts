import { definePlugin, type Plugin } from "../../core/define-plugin.ts";
import {
  type FileEditInput,
  injectedFile,
  type InjectedFileOptions,
} from "../_utils/injected-file.ts";

export const notes = (
  options: InjectedFileOptions = {},
): Plugin<{ update_notes: FileEditInput }> => {
  const path = options.path ?? "NOTES.md";
  const maxChars = options.maxChars ?? 4_000;
  const file = injectedFile({
    id: "notes",
    path,
    maxChars,
    priority: 50,
    heading: `## Notes\nDurable facts saved in earlier sessions (${path}). Keep them current with update_notes.`,
    description: [
      `Edit ${path}, your notes. They are loaded at the start of every private session, so what you save here is known next time without being worked out again.`,
      "Save here: decisions and the reason for them, project details (names, structure, conventions, where things live), and lessons learned (what failed, what fixed it, what to avoid next time).",
      "Do not save here: facts about the user or their preferences (those go in the user profile, update_user_profile), progress on the current task, or anything true only today. Never save secrets.",
      `Keep it short and declarative, one fact per line, for example "Deploys go through the staging branch first." When something changes, replace the old line instead of adding one that contradicts it. The file holds at most ${maxChars} characters; when it is full, condense before adding.`,
      "replace_all rewrites the whole file. replace changes one exact piece of text (old_text) that appears exactly once.",
    ].join("\n\n"),
  });
  return definePlugin({
    id: "notes",
    scope: options.scope ?? "user",
    tools: { update_notes: file.tool },
    hooks: { sessionStart: file.sessionStart },
  });
};
