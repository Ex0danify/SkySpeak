import { describe, expect, it, vi } from "vitest";
import { useGateway } from "../../../../test/support/gateway.js";
import { joinVoice } from "../../../../test/support/voice.js";

const gateways = useGateway();

const relay = { id: "relay-a", name: "Relay one", relayHost: "relay.test", relayPort: 39087, token: "relay-token" };

describe("a join over an acceleration relay", () => {
  it("connects through the relay and names it to the browser and the admin console", async () => {
    const gateway = await gateways.start();
    vi.spyOn(gateway.adminService, "findAccelerationRelay").mockReturnValue(relay);

    const { socket, client } = await joinVoice(gateway, { nickname: "alice", accelerated: true, accelerationRelayId: relay.id });

    expect(client.options.acceleration).toEqual(relay);
    expect(socket.messagesOfType("connected")[0]).toMatchObject({ accelerated: true });
    const admin = await gateway.adminSession();
    const { sessions } = await (await admin.get("sessions")).json();
    expect(sessions).toEqual([expect.objectContaining({ relayName: "Relay one", relayTarget: "relay.test:39087" })]);
  });
});
