import { describe, expect, it } from "vitest";
import { useGateway } from "../../../../test/support/gateway.js";

const gateways = useGateway();

describe("the origin of a voice upgrade", () => {
  it.each([
    ["a foreign origin", "https://evil.test"],
    ["no origin", ""],
  ])("refuses %s with 403, keeps the ticket and logs both values", async (_label, origin) => {
    const gateway = await gateways.start();
    const ticket = gateway.ticket();

    await expect(gateway.openVoice(ticket, { origin })).rejects.toThrow("HTTP 403");

    expect(gateway.ts.created).toHaveLength(0);
    expect(gateway.logger.warn).toHaveBeenCalledWith({ origin, host: new URL(gateway.url).host }, expect.any(String));
    const socket = await gateway.openVoice(ticket);
    await socket.waitForMessage("channelList");
  });
});
