import { describe, expect, it } from "vitest";

import { parseSessionIds } from "./parse-session-ids.ts";

describe("parseSessionIds", () => {
  it("accepts a session id with optional user and group ids", () => {
    expect(
      parseSessionIds({ sessionId: "s1", userId: "u1", groupId: "g1" }),
    ).toMatchObject({
      ok: true,
      value: { sessionId: "s1", userId: "u1", groupId: "g1" },
    });
    expect(parseSessionIds({ sessionId: "s1" })).toMatchObject({
      ok: true,
      value: { sessionId: "s1" },
    });
  });

  it("accepts any non-empty string, since ids are encoded before they reach a path", () => {
    expect(
      parseSessionIds({ sessionId: "a/b", userId: "../Alice", groupId: ".." }),
    ).toMatchObject({ ok: true });
  });

  it.each([
    { sessionId: "" },
    { sessionId: "s1", userId: "" },
    { sessionId: 7 },
    {},
  ])("rejects ids that are missing or empty: %j", (input) => {
    const parsed = parseSessionIds(input);
    expect(parsed.ok ? undefined : parsed.error._tag).toBe("InvalidInputError");
  });

  it("says which strings are allowed", () => {
    const parsed = parseSessionIds({ sessionId: "s1", userId: "" });
    expect(parsed.ok ? undefined : parsed.error.message).toContain(
      "Any other string is allowed",
    );
  });
});
