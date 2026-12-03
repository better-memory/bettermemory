import { describe, expect, it } from "vitest";

import { betterMemory } from "../../core/better-memory.ts";
import { definePlugin } from "../../core/define-plugin.ts";
import { createScopedFileStore } from "../../core/scope/create-scoped-file-store.ts";
import { parseSessionIds } from "../../core/scope/parse-session-ids.ts";
import { scopeRoot } from "../../core/scope/scope-path.ts";
import { type FileStore } from "../../storage/file-store.ts";
import { inMemory } from "../../storage/in-memory/create-in-memory-storage.ts";
import { hermes } from "./hermes.ts";
import defaultIdentity from "./upstream/prompts/default-identity.md";
import headers from "./upstream/prompts/memory-block-headers.json";
import frameMemoryEnabled from "./upstream/prompts/memory-guidance.parts/frame-memory-enabled.md";
import skillsUnavailable from "./upstream/prompts/memory-guidance.parts/skills-unavailable.md";
import guidanceTail from "./upstream/prompts/memory-guidance.parts/tail.md";
import schema from "./upstream/prompts/memory.schema.json";
import sessionSearchGuidance from "./upstream/prompts/session-search-guidance.md";
import sessionSearchSchema from "./upstream/prompts/session-search.schema.json";

const ids = parseSessionIds({ sessionId: "s1", userId: "u1" });
if (!ids.ok) throw ids.error;
const root = scopeRoot("user", ids.value);
if (!root.ok) throw root.error;

const seed = async (files: FileStore, path: string, text: string) => {
  expect(
    (await createScopedFileStore(files, root.value).write(path, text)).ok,
  ).toBe(true);
};

const separator = "\u2550".repeat(46);
const dash = "\u2014";

describe("hermes preset fidelity", () => {
  it("offers Hermes's memory and session_search tools with their descriptions and schemas verbatim", () => {
    const session = betterMemory({
      storage: inMemory(),
      plugins: [hermes()],
      transcripts: { source: "bettermemory" },
    }).session({ sessionId: "s1", userId: "u1" });
    expect(session.tools).toEqual([
      {
        name: sessionSearchSchema.name,
        description: sessionSearchSchema.description,
        inputSchema: sessionSearchSchema.parameters,
      },
      {
        name: schema.name,
        description: schema.description,
        inputSchema: schema.parameters,
      },
    ]);
  });

  it("injects and describes only text found verbatim in upstream/", async () => {
    const stringsOf = (value: unknown): string[] =>
      typeof value === "string"
        ? [value]
        : typeof value === "object" && value !== null
          ? Object.values(value).flatMap(stringsOf)
          : [];
    const vendored = [
      ...[
        defaultIdentity,
        frameMemoryEnabled,
        skillsUnavailable,
        guidanceTail,
        sessionSearchGuidance,
      ].map((text) => text.slice(0, -1)),
      ...stringsOf([schema, sessionSearchSchema, headers]),
    ].toSorted((a, b) => b.length - a.length);
    const session = betterMemory({
      storage: inMemory(),
      plugins: [hermes()],
      transcripts: { source: "bettermemory" },
    }).session({ sessionId: "s1", userId: "u1" });
    const lines = [
      ...(await session.sessionStart()).split("\n\n"),
      ...session.tools.map(({ description }) => description),
    ].flatMap((text) => text.split("\n"));
    const notVendored = lines.filter(
      (line) =>
        !vendored.some((text) => text.includes(line)) &&
        vendored.reduce((rest, text) => rest.replaceAll(text, ""), line) !== "",
    );
    expect(notVendored).toEqual([]);
  });

  it("injects the default identity, both guidance lines and both frozen blocks in Hermes's order", async () => {
    const { files } = inMemory();
    await seed(files, "MEMORY.md", "Runs Ubuntu 22.04\n\u00a7\nUses pnpm");
    await seed(files, "USER.md", "Name is Ada");
    const context = await betterMemory({
      storage: files,
      plugins: [hermes()],
      transcripts: { source: "bettermemory" },
    })
      .session({ sessionId: "s1", userId: "u1" })
      .sessionStart();
    expect(context).toBe(
      [
        defaultIdentity.slice(0, -1),
        [frameMemoryEnabled, skillsUnavailable, guidanceTail]
          .map((part) => part.slice(0, -1))
          .join(""),
        sessionSearchGuidance.slice(0, -1),
        `${separator}\n${headers.memory} [1% ${dash} 29/2,200 chars]\n${separator}\nRuns Ubuntu 22.04\n\u00a7\nUses pnpm`,
        `${separator}\n${headers.user} [0% ${dash} 11/1,375 chars]\n${separator}\nName is Ada`,
      ].join("\n\n"),
    );
  });

  it("caps the header percentage at 100 and floors it", async () => {
    const { files } = inMemory();
    await seed(files, "USER.md", "x".repeat(2000));
    await seed(files, "MEMORY.md", "y".repeat(1474));
    const context = await betterMemory({
      storage: files,
      plugins: [hermes.memoryFile(), hermes.userFile()],
    })
      .session({ sessionId: "s1", userId: "u1" })
      .sessionStart();
    expect(context).toContain(`[67% ${dash} 1,474/2,200 chars]`);
    expect(context).toContain(`[100% ${dash} 2,000/1,375 chars]`);
  });

  it("injects no MEMORY or USER block when the store is empty or the chat is shared", async () => {
    const { files } = inMemory();
    await seed(files, "USER.md", "Name is Ada");
    const memory = betterMemory({
      storage: files,
      plugins: [hermes.memoryFile(), hermes.userFile()],
    });
    expect(
      await memory.session({ sessionId: "s1", userId: "u1" }).sessionStart(),
    ).not.toContain(headers.memory);
    expect(
      await memory
        .session({ sessionId: "s2", userId: "u1", visibility: "shared" })
        .sessionStart(),
    ).toBe("");
  });

  it("refuses to start when the memory tool lacks Hermes's memory and user files", () => {
    expect(() =>
      betterMemory({ storage: inMemory(), plugins: [hermes.memoryTool()] }),
    ).toThrow(
      'Plugin "memoryTool" requires the hermes "memoryFile" plugin, and plugins has none. Add hermes.memoryFile() to plugins.',
    );
    const otherMemoryFile = definePlugin({
      id: "memoryFile",
      preset: "openclaw",
    });
    expect(() =>
      betterMemory({
        storage: inMemory(),
        plugins: [hermes(), otherMemoryFile],
      }),
    ).toThrow(
      'Plugin "memoryTool" requires the hermes "memoryFile" plugin, but the "memoryFile" plugin given is from openclaw. Add hermes.memoryFile() to plugins.',
    );
  });

  it("refuses to start with transcripts turned off, saying to turn them on or remove sessionSearch", () => {
    expect(() =>
      betterMemory({
        storage: inMemory(),
        plugins: [hermes()],
        transcripts: false,
      }),
    ).toThrow(
      'Plugin "sessionSearch" requires a transcript source, and transcripts are turned off: remove transcripts: false (or source: false), or remove the plugin.',
    );
  });

  it("runs a plugin listed twice once, the later copy replacing the earlier", async () => {
    const { files } = inMemory();
    await seed(files, "USER.md", "Name is Ada");
    const context = await betterMemory({
      storage: files,
      plugins: [hermes(), hermes.userFile()],
      transcripts: { source: "bettermemory" },
    })
      .session({ sessionId: "s1", userId: "u1" })
      .sessionStart();
    expect(context.split(headers.user)).toHaveLength(2);
  });
});
