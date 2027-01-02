import { describe, expect, it } from "vitest";
import { parseStreamNotification } from "./streamNotifications.js";

describe("parseStreamNotification", () => {
  it("reads an announced stream", () => {
    expect(parseStreamNotification("notifystreamstarted", { id: "s1", clid: "7", name: "Raid", audio: "1" })).toEqual({
      kind: "started",
      streamId: "s1",
      clientId: 7,
      name: "Raid",
      audio: true,
    });
    expect(parseStreamNotification("notifystreaminfo", { stream_id: "s1", clid: "7", name: "" })).toEqual({
      kind: "info",
      streamId: "s1",
      clientId: 7,
      name: undefined,
      audio: false,
    });
  });

  it("reads who joins, leaves and answers", () => {
    expect(parseStreamNotification("notifystreamstopped", { id: "s1" })).toEqual({ kind: "stopped", streamId: "s1" });
    expect(parseStreamNotification("notifyjoinstreamrequest", { id: "s1", clid: "3" })).toEqual({
      kind: "joinRequest",
      streamId: "s1",
      clientId: 3,
    });
    expect(parseStreamNotification("notifystreamclientleft", { id: "s1", clid: "3" })).toEqual({
      kind: "clientLeft",
      streamId: "s1",
      clientId: 3,
    });
    expect(parseStreamNotification("notifyrespondjoinstreamrequest", { id: "s1", offer: "v=0" })).toEqual({
      kind: "joinResponse",
      streamId: "s1",
      offer: "v=0",
    });
    expect(parseStreamNotification("notifyrespondjoinstreamrequest", { id: "s1" })).toMatchObject({ offer: "" });
  });

  it("hands the signal on as text, from either field", () => {
    expect(parseStreamNotification("notifystreamsignaling", { id: "s1", clid: "3", json: "{}" })).toEqual({
      kind: "signaling",
      streamId: "s1",
      clientId: 3,
      json: "{}",
    });
    expect(parseStreamNotification("notifystreamsignaling", { id: "s1", data: "[]" })).toMatchObject({
      clientId: undefined,
      json: "[]",
    });
    expect(parseStreamNotification("notifystreamsignaling", { id: "s1" })).toMatchObject({ json: "" });
  });

  it("refuses what misses its stream or client, and other notifications", () => {
    expect(parseStreamNotification("notifystreamstarted", { clid: "7" })).toBeUndefined();
    for (const clid of [undefined, "0", "abc", "70000"]) {
      const row: Record<string, string> = clid === undefined ? { id: "s1" } : { id: "s1", clid };
      expect(parseStreamNotification("notifystreamstarted", row)).toBeUndefined();
      expect(parseStreamNotification("notifyjoinstreamrequest", row)).toBeUndefined();
    }
    expect(parseStreamNotification("notifyclientpoke", { id: "s1" })).toBeUndefined();
  });
});
