import { describe, expect, it } from "vitest";
import {
  CommandTimeoutError,
  HandshakeError,
  TSServerError,
  TSTransportError,
  type TSTransportErrorCode,
} from "../../../lib/teamspeak/index.js";
import { describeTSError, normalizeTSError, type GatewayErrorCode } from "./errors.js";

describe("normalizeTSError with the lib error classes", () => {
  it.each<[number, GatewayErrorCode]>([
    [513, "nickname_in_use"],
    [781, "channel_password_required"],
    [1028, "authentication_failed"],
    [1541, "invalid_parameter_size"],
    [3329, "banned"],
  ])("maps server error id %i to %s", (id, code) => {
    expect(normalizeTSError(new TSServerError({ id, serverMessage: "x" })).code).toBe(code);
  });

  it("reads the level a server asks for from its refusal of a too weak identity, as the handshake reports it", () => {
    const refused = (extraMessage?: string) =>
      normalizeTSError(
        new HandshakeError("clientinit", "the server refused: could not validate client identity", {
          cause: new TSServerError({ id: 519, serverMessage: "could not validate client identity", extraMessage }),
        }),
      );
    expect(refused("24")).toMatchObject({ code: "identity_security_level_too_low", diagnostics: { requiredLevel: 24 } });
    expect(describeTSError(refused("24"))).toContain("requiredLevel=24");
    expect(refused().diagnostics.requiredLevel).toBeUndefined();
    expect(refused("not a level").diagnostics.requiredLevel).toBeUndefined();
  });

  it("reads how long a ban lasts from the refusal of a banned identity", () => {
    const refusal = (extraMessage: string) =>
      normalizeTSError(new TSServerError({ id: 3329, serverMessage: "connection failed, you are banned", extraMessage }));
    expect(refusal('You are banned temporarily. Reason: "spam"\nTry again in 00:59:58').diagnostics.banSeconds).toBe(3598);
    expect(refusal('You are banned permanently. Reason: "spam"').diagnostics.banSeconds).toBe(0);
    expect(refusal("a wording we do not know").diagnostics.banSeconds).toBeUndefined();
  });

  it("keeps id and server message in the diagnostics", () => {
    const error = normalizeTSError(
      new TSServerError({
        id: 3329,
        serverMessage: "connection failed, you are banned",
        extraMessage: "you may retry in 540 seconds",
      }),
    );
    expect(error.diagnostics).toMatchObject({
      name: "TSServerError",
      id: "3329",
      serverMessage: "connection failed, you are banned",
    });
    expect(describeTSError(error)).toContain("id=3329");
  });

  it("falls back to unknown for an unnamed server id", () => {
    expect(normalizeTSError(new TSServerError({ id: 2568, serverMessage: "insufficient client permissions" })).code).toBe("unknown");
  });

  it.each<[TSTransportErrorCode, GatewayErrorCode]>([
    ["timeout", "timeout"],
    ["ackTimeout", "timeout"],
    ["malformedData", "protocol_negotiation_failed"],
    ["closedByServer", "connection_reset"],
    ["closed", "connection_reset"],
  ])("maps transport code %s to %s", (transportCode, code) => {
    expect(normalizeTSError(new TSTransportError(transportCode, "x")).code).toBe(code);
  });

  it("classifies a socket error by its cause", () => {
    const cause = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:9987"), { code: "ECONNREFUSED" });
    expect(normalizeTSError(new TSTransportError("socketError", "send failed", { cause })).code).toBe("connection_refused");
  });

  it("maps a command timeout to timeout", () => {
    expect(normalizeTSError(new CommandTimeoutError("clientmove", 5000)).code).toBe("timeout");
  });

  it("uses the server id behind a handshake error, and protocol negotiation without one", () => {
    const refused = new HandshakeError("clientinit", "server refused", {
      cause: new TSServerError({ id: 1027, serverMessage: "max clients reached" }),
    });
    expect(normalizeTSError(refused).code).toBe("server_full");
    expect(normalizeTSError(new HandshakeError("initivexpand2", "server proof invalid")).code).toBe("protocol_negotiation_failed");
  });

  it.each<[number, string, GatewayErrorCode]>([
    [1028, "invalid server password", "authentication_failed"],
    [3329, "connection failed, you are banned", "banned"],
    [513, "nickname is already in use", "nickname_in_use"],
    [781, "invalid channel password", "channel_password_required"],
  ])("tells a refused clientinit with id %i apart from a protocol failure", (id, serverMessage, code) => {
    const refused = new HandshakeError("clientinit", "server refused", { cause: new TSServerError({ id, serverMessage }) });
    expect(normalizeTSError(refused).code).toBe(code);
  });
});
