import { type Plugin } from "../../../core/define-plugin.ts";
import { entryFile } from "../_utils/entry-file.ts";

export const userFile = (): Plugin => entryFile("user");
