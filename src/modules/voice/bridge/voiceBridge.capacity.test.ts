import { describe, expect, it, vi } from "vitest";
import { useGateway } from "../../../../test/support/gateway.js";
import { joinVoice } from "../../../../test/support/voice.js";
import { GATEWAY_CLOSE } from "../../../protocol/index.js";

// Room for one session, so the second join meets a full gateway without opening a hundred.
vi.mock("../../../shared/constants.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../shared/constants.js")>()),
  MAX_ACTIVE_SESSIONS: 1,
  canAcceptSession: (activeSessionCount: number) => activeSessionCount < 1,
}));

const gateways = useGateway();

describe("a full gateway", () => {
  it("closes the next join with GATEWAY_FULL before it reaches TeamSpeak, and keeps the session it has", async () => {
    const gateway = await gateways.start();
    const first = await joinVoice(gateway, { nickname: "first" });
    const refused = await gateway.openVoice(gateway.ticket({ nickname: "second" }));
    expect(await refused.waitForClose()).toEqual({ code: GATEWAY_CLOSE.GATEWAY_FULL, reason: "GATEWAY_FULL" });
    expect(refused.messages).toEqual([]);
    expect(gateway.ts.created.map((client) => client.options.nickname)).toEqual(["first"]);
    expect(first.socket.closeInfo).toBeNull();
  });
});
