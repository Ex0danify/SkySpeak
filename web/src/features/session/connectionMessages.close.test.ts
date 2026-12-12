// What the browser makes of a gateway close. The reason is trusted first, the number covers a proxy that drops it.
import { describe, expect, it } from "vitest";
import { CLOSE_REASON, GATEWAY_CLOSE } from "@protocol";
import { closeErrorCode, closeReason } from "@/features/session/connectionMessages";

describe("closeErrorCode", () => {
  it.each([
    [GATEWAY_CLOSE.GOING_AWAY, "GATEWAY_RESTARTING"],
    [GATEWAY_CLOSE.POLICY_VIOLATION, "CONNECTION_FAILED"],
    [GATEWAY_CLOSE.JOIN_TICKET_REQUIRED, "JOIN_TICKET_REQUIRED"],
    [GATEWAY_CLOSE.CONNECT_FAILED, "CONNECTION_FAILED"],
    [GATEWAY_CLOSE.GATEWAY_FULL, "GATEWAY_FULL"],
    [GATEWAY_CLOSE.IDENTITY_IN_USE, "IDENTITY_IN_USE"],
    [GATEWAY_CLOSE.ACCELERATION_UNAVAILABLE, "ACCELERATION_UNAVAILABLE"],
    [GATEWAY_CLOSE.PROTOCOL_MISMATCH, "PROTOCOL_MISMATCH"],
    [1006, "GATEWAY_NETWORK_LOST"],
    [1011, "GATEWAY_SESSION_ENDED"],
  ])("reads a bare %i as %s", (code, expected) => {
    expect(closeErrorCode(code)).toBe(expected);
  });

  it.each([
    [GATEWAY_CLOSE.JOIN_TICKET_REQUIRED, "JOIN_TICKET_REQUIRED"],
    [GATEWAY_CLOSE.CONNECT_FAILED, "BANNED"],
    [GATEWAY_CLOSE.CONNECT_FAILED, "IDENTITY_INVALID"],
    [GATEWAY_CLOSE.CONNECT_FAILED, "TEAM_SPEAK_CLIENT_UNAVAILABLE"],
    [GATEWAY_CLOSE.GATEWAY_FULL, "GATEWAY_FULL"],
    [GATEWAY_CLOSE.IDENTITY_IN_USE, "IDENTITY_IN_USE"],
    [GATEWAY_CLOSE.ACCELERATION_UNAVAILABLE, "ACCELERATION_UNAVAILABLE"],
    [GATEWAY_CLOSE.PROTOCOL_MISMATCH, "PROTOCOL_MISMATCH"],
  ])("takes the reason the gateway sends with %i (%s) as the failure", (code, reason) => {
    expect(closeErrorCode(code, reason)).toBe(reason);
  });

  it("reads an admin ending the session from the reason of a plain close", () => {
    expect(closeErrorCode(GATEWAY_CLOSE.NORMAL, CLOSE_REASON.ADMIN_TERMINATED)).toBe("ADMIN_TERMINATED");
  });

  it("falls back to the number for a reason it cannot explain", () => {
    expect(closeErrorCode(GATEWAY_CLOSE.POLICY_VIOLATION, "AUDIO_FRAME_RATE_LIMITED")).toBe("CONNECTION_FAILED");
    expect(closeErrorCode(4999, "")).toBe("CONNECTION_FAILED");
  });
});

describe("closeReason", () => {
  it("explains a full gateway in its own words, not as a TeamSpeak refusal", () => {
    expect(closeReason(GATEWAY_CLOSE.GATEWAY_FULL)).toEqual({ key: "err_GATEWAY_FULL" });
  });
});
