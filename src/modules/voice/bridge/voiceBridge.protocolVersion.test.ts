import { describe, expect, it } from "vitest";
import { useGateway, voiceQuery } from "../../../../test/support/gateway.js";
import { WsClient } from "../../../../test/support/wsClient.js";
import { GATEWAY_CLOSE } from "../../../protocol/index.js";

const gateways = useGateway();

describe("a page built for another protocol version", () => {
  it.each([
    ["another version", (ticket: string) => voiceQuery(ticket, "0badc0ffee00")],
    ["no version", (ticket: string) => `?ticket=${encodeURIComponent(ticket)}`],
  ])("is closed with PROTOCOL_MISMATCH for %s, before TeamSpeak sees it and with the ticket unspent", async (_, query) => {
    const gateway = await gateways.start();
    const ticket = gateway.ticket();
    const socket = await WsClient.open(`${gateway.wsUrl}${query(ticket)}`);
    expect(await socket.waitForClose()).toEqual({ code: GATEWAY_CLOSE.PROTOCOL_MISMATCH, reason: "PROTOCOL_MISMATCH" });
    expect(socket.messages).toEqual([]);
    expect(gateway.ts.created).toEqual([]);
    expect(gateway.joinTickets.consume(ticket)).not.toBeNull();
  });
});
