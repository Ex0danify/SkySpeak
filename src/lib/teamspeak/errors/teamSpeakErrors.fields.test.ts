import { describe, expect, it } from "vitest";
import { TSErrorId, tsErrorIdName } from "./errorIds.js";
import { CommandTimeoutError, HandshakeError, TSError, TSServerError, TSTransportError } from "./teamSpeakErrors.js";

describe("TSServerError", () => {
  it("keeps every field of the error answer", () => {
    const error = new TSServerError({
      id: 2568,
      serverMessage: "insufficient client permissions",
      extraMessage: "x",
      failedPermissionId: 42,
      returnCode: "r1",
    });
    expect(error).toBeInstanceOf(TSError);
    expect(error).toMatchObject({ name: "TSServerError", id: 2568, extraMessage: "x", failedPermissionId: 42, returnCode: "r1" });
    expect(error.message).toBe("TeamSpeak server error: insufficient client permissions, x (id=2568)");
    expect(error.idName).toBe("permissionsClientInsufficient");
  });

  it("leaves optional fields undefined and unknown ids unnamed", () => {
    const error = new TSServerError({ id: 1, serverMessage: "undefined" });
    expect(error.message).toBe("TeamSpeak server error: undefined (id=1)");
    expect(error.extraMessage).toBeUndefined();
    expect(error.failedPermissionId).toBeUndefined();
    expect(error.returnCode).toBeUndefined();
    expect(error.idName).toBeUndefined();
  });
});

describe("other error classes", () => {
  it("carry their code, command and step", () => {
    const cause = new Error("EHOSTUNREACH");
    const transport = new TSTransportError("socketError", "send failed", { cause });
    expect(transport).toMatchObject({ name: "TSTransportError", code: "socketError", message: "send failed", cause });

    const timeout = new CommandTimeoutError("clientmove", 5000);
    expect(timeout).toMatchObject({ name: "CommandTimeoutError", command: "clientmove", timeoutMs: 5000 });
    expect(timeout.message).toContain("5000 ms");

    const handshake = new HandshakeError("initivexpand2", "server proof invalid");
    expect(handshake).toMatchObject({ name: "HandshakeError", step: "initivexpand2" });
    expect(handshake.message).toBe("TeamSpeak handshake failed at initivexpand2: server proof invalid");
    expect(new TSError("plain").name).toBe("TSError");
  });
});

describe("TSErrorId", () => {
  it("matches the decimal ids servers send", () => {
    expect(TSErrorId.clientNicknameInUse).toBe(513);
    expect(TSErrorId.channelInvalidPassword).toBe(781);
    expect(TSErrorId.serverMaxClientsReached).toBe(1027);
    expect(TSErrorId.serverInvalidPassword).toBe(1028);
    expect(TSErrorId.parameterInvalidSize).toBe(1541);
    expect(TSErrorId.handshakeFailed).toBe(1806);
    expect(TSErrorId.accountingSlotLimitReached).toBe(2817);
    expect(TSErrorId.connectFailedBanned).toBe(3329);
    expect(TSErrorId.banFlooding).toBe(3331);
  });

  it("has unique ids and names them back", () => {
    const ids = Object.values(TSErrorId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(tsErrorIdName(0x0201)).toBe("clientNicknameInUse");
    expect(tsErrorIdName(0x0410)).toBeUndefined();
  });
});
