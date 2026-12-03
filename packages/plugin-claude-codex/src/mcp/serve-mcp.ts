import {
  type BetterMemoryConfigError,
  ok,
  type Result,
} from "@bettermemory/core";

import packageJson from "../../package.json" with { type: "json" };
import { type Dialect, type PluginEnv } from "../memory/dialects.ts";
import { mcpHandlers } from "./mcp-handlers.ts";

export const serveMcp = async (
  dialect: Dialect,
  projectDir: string | undefined,
  env: PluginEnv,
): Promise<Result<void, BetterMemoryConfigError>> => {
  const handlers = await mcpHandlers(dialect, projectDir, env);
  if (!handlers.ok) return handlers;
  const { instructions, tools, callTool } = handlers.value;
  const [
    { Server },
    { StdioServerTransport },
    { CallToolRequestSchema, ListToolsRequestSchema },
  ] = await Promise.all([
    import("@modelcontextprotocol/sdk/server/index.js"),
    import("@modelcontextprotocol/sdk/server/stdio.js"),
    import("@modelcontextprotocol/sdk/types.js"),
  ]);
  const server = new Server(
    { name: "bettermemory", version: packageJson.version },
    { capabilities: { tools: {} }, instructions },
  );
  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: tools.map(({ name, description, inputSchema }) => ({
      name,
      description,
      inputSchema: { ...inputSchema, type: "object" as const },
    })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const { text, isError } = await callTool(
      params.name,
      params.arguments ?? {},
    );
    return { content: [{ type: "text" as const, text }], isError };
  });
  await server.connect(new StdioServerTransport());
  return ok(undefined);
};
