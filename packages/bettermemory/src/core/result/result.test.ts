import { describe, expect, it } from "vitest";

import { err, fromPromise, fromThrowable, ok } from "./result.ts";

describe("result", () => {
  it("wraps a value and an error", () => {
    expect(ok(1)).toMatchObject({ ok: true, value: 1 });
    expect(err("no")).toMatchObject({ ok: false, error: "no" });
  });

  it("turns a rejected promise into an error result", async () => {
    const rejected = await fromPromise(
      Promise.reject(new Error("disk")),
      (cause) => `failed: ${String(cause)}`,
    );
    expect(rejected).toMatchObject({ ok: false, error: "failed: Error: disk" });
    expect(await fromPromise(Promise.resolve(2), String)).toMatchObject({
      ok: true,
      value: 2,
    });
  });

  it("turns a throw into an error result", () => {
    const thrown = fromThrowable(
      () => JSON.parse("{") as unknown,
      () => "bad json",
    );
    expect(thrown).toMatchObject({ ok: false, error: "bad json" });
  });
});
