import {
  type HookContext,
  type Logger,
  type ToolError,
  type ToolSpec,
} from "./define-plugin.ts";
import {
  InvalidInputError,
  NotFoundError,
  PluginError,
} from "./result/errors.ts";
import { err, fromPromise, type Result } from "./result/result.ts";

export interface ToolResult {
  text: string;
  isError: boolean;
}

export interface BoundTool {
  spec: ToolSpec<unknown>;
  ctx: HookContext;
}

export const callTool = async (
  tools: ReadonlyMap<string, BoundTool>,
  name: string,
  input: unknown,
  log: Logger,
): Promise<ToolResult> => {
  const run = async (): Promise<Result<string, ToolError>> => {
    const tool = tools.get(name);
    if (tool === undefined)
      return err(
        new NotFoundError(
          `There is no tool named "${name}". ${tools.size === 0 ? "There are no tools." : `The tools are: ${[...tools.keys()].join(", ")}.`}`,
        ),
      );
    const validated = await tool.spec.input["~standard"].validate(input);
    if (validated.issues !== undefined)
      return err(
        new InvalidInputError(
          validated.issues
            .map(({ message, path = [] }) => {
              const at = path
                .map((segment) =>
                  String(typeof segment === "object" ? segment.key : segment),
                )
                .join(".");
              return at === "" ? message : `${at}: ${message}`;
            })
            .join("; "),
        ),
      );
    return tool.spec.execute(validated.value, tool.ctx);
  };
  const ran = await fromPromise(Promise.resolve().then(run), (cause) => cause);
  const returned: unknown = ran.ok ? ran.value : undefined;
  const isResult =
    returned instanceof Object &&
    "ok" in returned &&
    typeof returned.ok === "boolean";
  if (!isResult)
    log.error(
      `bettermemory: the tool "${name}" ${ran.ok ? "returned something other than a Result" : "threw"}`,
      ran.ok ? returned : ran.error,
    );
  const result =
    ran.ok && isResult
      ? ran.value
      : err(
          new PluginError(
            `The tool "${name}" failed unexpectedly. Tell the user it is not working right now.`,
          ),
        );
  if (result.ok) return { text: result.value, isError: false };
  return {
    text: `${result.error._tag}: ${result.error.message}`,
    isError: true,
  };
};
