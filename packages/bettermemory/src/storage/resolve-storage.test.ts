import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { betterMemory } from "../core/better-memory.ts";

describe("default storage", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("throws on a serverless runtime when no storage is set, and creates no folder", () => {
    const project = mkdtempSync(join(tmpdir(), "bettermemory-"));
    vi.spyOn(process, "cwd").mockReturnValue(project);
    vi.stubEnv("VERCEL", "1");
    expect(() => betterMemory({})).toThrow(
      /serverless runtime \(VERCEL is set\).*Set a database storage/,
    );
    expect(existsSync(join(project, ".bettermemory"))).toBe(false);
  });

  it("names the folder it cannot write to", () => {
    vi.stubEnv("VERCEL", "");
    const notAFolder = join(mkdtempSync(join(tmpdir(), "bm-")), "a-file");
    writeFileSync(notAFolder, "");
    vi.spyOn(process, "cwd").mockReturnValue(notAFolder);
    expect(() => betterMemory({})).toThrow(/cannot write to/);
  });
});
