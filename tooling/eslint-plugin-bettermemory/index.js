import { layerImports } from "./rules/layer-imports.js";
import { maxCommentLines } from "./rules/max-comment-lines.js";
import { mustUseResult } from "./rules/must-use-result.js";
import { noCallOrderAssertion } from "./rules/no-call-order-assertion.js";
import { noEmDash } from "./rules/no-em-dash.js";
import { noGenericSharedDir } from "./rules/no-generic-shared-dir.js";
import { noLet } from "./rules/no-let.js";
import { noMockOwnModule } from "./rules/no-mock-own-module.js";
import { noProcessEnvWrite } from "./rules/no-process-env-write.js";
import { noSingleUseFunction } from "./rules/no-single-use-function.js";
import { noThrow } from "./rules/no-throw.js";
import { noTry } from "./rules/no-try.js";
import { noTypesFile } from "./rules/no-types-file.js";
import { noUncheckedCast } from "./rules/no-unchecked-cast.js";
import { noVagueName } from "./rules/no-vague-name.js";
import { oneValueExportPerFile } from "./rules/one-value-export-per-file.js";

export const rules = {
  "layer-imports": layerImports,
  "max-comment-lines": maxCommentLines,
  "must-use-result": mustUseResult,
  "no-call-order-assertion": noCallOrderAssertion,
  "no-em-dash": noEmDash,
  "no-generic-shared-dir": noGenericSharedDir,
  "no-let": noLet,
  "no-mock-own-module": noMockOwnModule,
  "no-process-env-write": noProcessEnvWrite,
  "no-single-use-function": noSingleUseFunction,
  "no-throw": noThrow,
  "no-try": noTry,
  "no-types-file": noTypesFile,
  "no-unchecked-cast": noUncheckedCast,
  "no-vague-name": noVagueName,
  "one-value-export-per-file": oneValueExportPerFile,
};

const plugin = { meta: { name: "bettermemory" }, rules };

export default plugin;
