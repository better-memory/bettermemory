import { isBuiltin } from "node:module";
import { dirname, resolve } from "node:path";

const SRC = "/packages/bettermemory/src/";
const SDK = /^(ai|openai)(\/|$)|^@(ai-sdk|anthropic-ai|openai)\//;
const PRESET_SUBPATH = /^@bettermemory\/core\/(openclaw|hermes)$/;
const ADAPTER_SUBPATH =
  /^@bettermemory\/core\/(ai-sdk|claude-agent-sdk|openai-agents)$/;

const posix = (path) => path.replace(/\\/g, "/");

const layerOf = (file) => {
  const at = file.indexOf(SRC);
  if (at === -1) return undefined;
  return file.slice(at + SRC.length).split("/")[0];
};

const targetOf = (file, source) =>
  source.startsWith(".")
    ? layerOf(posix(resolve(dirname(file), source)))
    : undefined;

const sourcesOf = (node) => {
  if (node.type === "ImportExpression")
    return node.source.type === "Literal" ? [node.source] : [];
  return node.source ? [node.source] : [];
};

export const layerImports = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Plugins and presets import neither Node built-ins, harness SDKs nor adapters; adapters don't import plugins or presets.",
    },
    schema: [],
    messages: {
      pluginImportsNode:
        "Plugins and presets run on every harness and runtime, so they can't import the Node built-in `{{source}}`. Read and write through the ScopedFileStore and storage the session hands you.",
      pluginImportsSdk:
        "Plugins and presets can't import the harness SDK `{{source}}`. Put SDK code in src/adapters/ and register tools and hooks through definePlugin.",
      pluginImportsAdapter:
        "Plugins and presets can't import adapters (`{{source}}`). Memory logic runs on every harness: register tools and hooks through definePlugin and let the adapter translate them.",
      adapterImportsPlugin:
        "Adapters can't import plugins or presets (`{{source}}`). Take a session from core and translate it for the SDK; memory logic belongs in a plugin the user passes to betterMemory().",
    },
  },
  create(context) {
    const file = posix(context.filename);
    const layer = layerOf(file);
    if (layer !== "plugins" && layer !== "presets" && layer !== "adapters")
      return {};

    const checkPlugin = (source) => {
      if (isBuiltin(source.value))
        return context.report({
          node: source,
          messageId: "pluginImportsNode",
          data: { source: source.value },
        });
      if (SDK.test(source.value))
        return context.report({
          node: source,
          messageId: "pluginImportsSdk",
          data: { source: source.value },
        });
      if (
        targetOf(file, source.value) === "adapters" ||
        ADAPTER_SUBPATH.test(source.value)
      )
        context.report({
          node: source,
          messageId: "pluginImportsAdapter",
          data: { source: source.value },
        });
    };

    const checkAdapter = (source) => {
      const target = targetOf(file, source.value);
      if (
        target === "plugins" ||
        target === "presets" ||
        PRESET_SUBPATH.test(source.value)
      )
        context.report({
          node: source,
          messageId: "adapterImportsPlugin",
          data: { source: source.value },
        });
    };

    const check = (node) =>
      sourcesOf(node)
        .filter((source) => typeof source.value === "string")
        .forEach(layer === "adapters" ? checkAdapter : checkPlugin);

    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
};
