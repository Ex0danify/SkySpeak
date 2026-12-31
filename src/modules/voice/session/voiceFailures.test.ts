import { describe, expect, it, vi } from "vitest";
import { publicFailureDetail, sendProtocolError } from "./voiceFailures.js";

type Normalized = Parameters<typeof publicFailureDetail>[0];

function normalized(diagnostics: { serverMessage?: string; id?: string }): Normalized {
  return { diagnostics } as unknown as Normalized;
}

describe("publicFailureDetail", () => {
  it("joins the server message and the error id", () => {
    expect(publicFailureDetail(normalized({ serverMessage: "channel full", id: "769" }))).toBe("channel full; server error id=769");
  });

  it("returns undefined when there is nothing to show", () => {
    expect(publicFailureDetail(normalized({}))).toBeUndefined();
    expect(publicFailureDetail(normalized({ serverMessage: "  ", id: " " }))).toBeUndefined();
  });

  it("strips control characters, collapses whitespace and caps at 160 characters", () => {
    expect(publicFailureDetail(normalized({ serverMessage: "a\u0000b\n\nc\t d" }))).toBe("a b c d");
    expect(publicFailureDetail(normalized({ serverMessage: "x".repeat(300) }))?.length).toBe(160);
  });
});

describe("sendProtocolError", () => {
  it("sends a non-recoverable error frame", () => {
    const send = vi.fn();
    sendProtocolError(send, "SESSION_NOT_READY", "msg");
    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: "error",
      error: { code: "SESSION_NOT_READY", message: "msg", recoverable: false },
    });
  });
});

describe("sendProtocolError params", () => {
  it("adds params only when given", () => {
    const sent: Record<string, unknown>[] = [];
    sendProtocolError((message) => sent.push(message), "SESSION_NOT_READY", "not ready");
    sendProtocolError((message) => sent.push(message), "SCREEN_SHARE_JOIN_FAILED", "join failed", { detail: "boom" });
    expect(sent).toEqual([
      { type: "error", error: { code: "SESSION_NOT_READY", message: "not ready", recoverable: false } },
      {
        type: "error",
        error: { code: "SCREEN_SHARE_JOIN_FAILED", message: "join failed", params: { detail: "boom" }, recoverable: false },
      },
    ]);
  });
});
