import { afterEach, describe, expect, it, vi } from "vitest";
import { RTCPeerConnection, useOPUS } from "werift";
import { type Gateway, useGateway } from "../../../../test/support/gateway.js";
import { ask, joinVoice } from "../../../../test/support/voice.js";
import { WebRtcMixer } from "../webrtc/webrtcMixer.js";

const gateways = useGateway();
const browsers: RTCPeerConnection[] = [];
afterEach(async () => {
  await Promise.all(browsers.splice(0).map((browser) => browser.close()));
});

const WEBRTC_ON = { webRtc: () => ({ enabled: true, udpPortRange: [41_200, 41_240] as [number, number] }) };

/** The ICE state of the session of `nickname` as the gateway sees it, read the way the admin console reads it. */
async function gatewayIceState(gateway: Gateway, nickname: string): Promise<string | undefined> {
  const admin = await gateway.adminSession();
  const { sessions } = (await (await admin.get("sessions")).json()) as {
    sessions: { nickname: string; audio: { webrtcIce: { state: string } | null } }[];
  };
  return sessions.find((session) => session.nickname === nickname)?.audio.webrtcIce?.state;
}

describe("TeamSpeak to browser while WebRTC sets up", () => {
  it("keeps relaying over the WebSocket until the peer connects, then leaves the room to WebRTC", async () => {
    const gateway = await gateways.start({ voiceBridgeOptions: WEBRTC_ON });
    const bob = gateway.ts.addMember("bob");
    const alice = await joinVoice(gateway, { nickname: "alice" });
    const browser = new RTCPeerConnection({ iceServers: [], iceUseDefaultStunServer: false, codecs: { audio: [useOPUS()] } });
    browsers.push(browser);
    browser.addTransceiver("audio", { direction: "sendrecv" });
    await browser.setLocalDescription(await browser.createOffer());
    const after = alice.socket.mark();
    alice.socket.send({ type: "webrtcOffer", payload: { sdp: { type: "offer", sdp: browser.localDescription!.sdp } } });
    const answer = await alice.socket.waitForMessage("webrtcAnswer", { after });
    expect(answer.payload).toEqual({ sdp: { type: "answer", sdp: expect.stringContaining("m=audio") } });

    // Signalling is done but no media path exists yet, so the room still arrives over the socket.
    bob.speak(Buffer.from([1, 2, 3]), 4);
    const [early] = await alice.socket.waitForBinaryCount(1);
    expect(early).toEqual(Buffer.from([4, 0, bob.id, 1, 2, 3]));

    await browser.setRemoteDescription((answer.payload as { sdp: { type: "answer"; sdp: string } }).sdp);
    await vi.waitFor(async () => expect(await gatewayIceState(gateway, "alice")).toBe("connected"), { timeout: 8000, interval: 100 });

    const relayed = alice.socket.binary.length;
    bob.speak(Buffer.from([4, 5, 6]), 4);
    await ask(alice, "sendTextMessage", { message: "" });
    expect(alice.socket.binary).toHaveLength(relayed);
  });

  it("frees the mixer state of a member who leaves", async () => {
    const removed = vi.spyOn(WebRtcMixer.prototype, "removeSpeaker");
    const gateway = await gateways.start({ voiceBridgeOptions: WEBRTC_ON });
    const bob = gateway.ts.addMember("bob");
    const alice = await joinVoice(gateway, { nickname: "alice" });
    const browser = new RTCPeerConnection({ iceServers: [], iceUseDefaultStunServer: false, codecs: { audio: [useOPUS()] } });
    browsers.push(browser);
    browser.addTransceiver("audio", { direction: "sendrecv" });
    await browser.setLocalDescription(await browser.createOffer());
    alice.socket.send({ type: "webrtcOffer", payload: { sdp: { type: "offer", sdp: browser.localDescription!.sdp } } });
    await alice.socket.waitForMessage("webrtcAnswer");

    gateway.ts.removeMember(bob.id);
    await alice.socket.waitForMessage("memberLeave");

    expect(removed).toHaveBeenCalledWith(bob.id);
    removed.mockRestore();
  });
});
