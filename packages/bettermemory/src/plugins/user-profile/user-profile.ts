import { definePlugin, type Plugin } from "../../core/define-plugin.ts";
import {
  type FileEditInput,
  injectedFile,
  type InjectedFileOptions,
} from "../_utils/injected-file.ts";

export const userProfile = (
  options: InjectedFileOptions = {},
): Plugin<{ update_user_profile: FileEditInput }> => {
  const path = options.path ?? "USER_PROFILE.md";
  const maxChars = options.maxChars ?? 2_000;
  const file = injectedFile({
    id: "userProfile",
    path,
    maxChars,
    priority: 60,
    heading: `## User profile\nWhat you know about the user from earlier sessions (${path}). Keep it current with update_user_profile.`,
    description: [
      `Edit ${path}, the user's profile. It is loaded at the start of every private session, so what you save here is known next time without the user repeating it.`,
      "Save here: stable preferences (tone, format, level of detail, languages and tools they favor), facts about the user (name, role, timezone, expertise), and how they like to work with you (ask first or just act, what to never do). Save a preference when the user states it or corrects you.",
      "Do not save here: details of the current task, anything true only today, or facts about the project or the world. Lasting facts that are not about the user go in notes (update_notes). Never save secrets.",
      `Keep it short and declarative, one fact per line, for example "Prefers short answers without preamble." When something changes, replace the old line instead of adding one that contradicts it. The file holds at most ${maxChars} characters; when it is full, condense before adding.`,
      "replace_all rewrites the whole file. replace changes one exact piece of text (old_text) that appears exactly once.",
    ].join("\n\n"),
  });
  return definePlugin({
    id: "userProfile",
    scope: options.scope ?? "user",
    tools: { update_user_profile: file.tool },
    hooks: { sessionStart: file.sessionStart },
  });
};
