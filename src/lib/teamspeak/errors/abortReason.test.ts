import { describe, expect, it } from "vitest";
import { abortReason } from "./abortReason.js";

describe("abortReason", () => {
  it("keeps an Error reason as it is", () => {
    const reason = new Error("stopped by the caller");
    expect(abortReason(AbortSignal.abort(reason))).toBe(reason);
  });

  it("keeps the DOMException of a plain abort", () => {
    const signal = AbortSignal.abort();
    expect(abortReason(signal)).toBe(signal.reason);
    expect(abortReason(signal)).toMatchObject({ name: "AbortError" });
  });

  it("turns a reason that is no Error into one", () => {
    const error = abortReason(AbortSignal.abort("stop"));
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("aborted");
  });

  it("gives an Error without a signal", () => {
    expect(abortReason(undefined).message).toBe("aborted");
  });
});
