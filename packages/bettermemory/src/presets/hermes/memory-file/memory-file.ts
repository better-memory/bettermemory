import { type Plugin } from "../../../core/define-plugin.ts";
import { entryFile } from "../_utils/entry-file.ts";

export const memoryFile = (): Plugin => entryFile("memory");
