/**
 * The browsers of bench-voice-sessions.ts, in processes of their own so that their work does not show
 * in the gateway's event loop. Started by that script, not by hand.
 */
import { MediaStreamTrack, RTCPeerConnection, RtpHeader, RtpPacket } from "werift";
import { createOpusCodec } from "../src/lib/opus/index.js";
import { sineFrames, sinePcmWireFrames } from "../test/support/audio.js";
import { WsClient } from "../test/support/wsClient.js";

export type Transport = "ws" | "webrtc";

export type ClientsRequest = { type: "join"; transport: Transport; url: string; talks: boolean } | { type: "count" };
export type ClientsReply = { type: "joined" } | { type: "count"; received: number } | { type: "failed"; error: string };

const FRAME_MS = 20;
const FRAME_SAMPLES = 960;

/** Audio packets or frames received since the last count. */
let received = 0;
/** One per talking session, each sends its next 20 ms of audio. */
const talkers: ((frame: number) => void)[] = [];

function opusFrames(): Buffer[] {
  const encoder = createOpusCodec(48_000, 1);
  const frames = sineFrames(440, 50).map((pcm) => encoder.encode(pcm));
  encoder.dispose();
  return frames;
}

const opus = opusFrames();
const pcm = sinePcmWireFrames(440, 50);

/** The browser side of WebRTC audio, like useWebRtcTransport. Returns the sender of the uplink. */
async function connectPeer(socket: WsClient): Promise<(frame: number) => void> {
  // Without the last option werift asks a public STUN server.
  const peer = new RTCPeerConnection({ iceServers: [], iceUseDefaultStunServer: false, iceUseIpv4: true, iceUseIpv6: false });
  const track = new MediaStreamTrack({ kind: "audio" });
  const transceiver = peer.addTransceiver(track, { direction: "sendrecv" });
  transceiver.onTrack.subscribe((remote) => remote.onReceiveRtp.subscribe(() => received++));
  await peer.setLocalDescription(await peer.createOffer());
  const offer = peer.localDescription!;
  const payloadType = Number(/^a=rtpmap:(\d+)\s+opus\/48000/im.exec(offer.sdp)?.[1] ?? 111);
  socket.send({ type: "webrtcOffer", payload: { sdp: { type: offer.type, sdp: offer.sdp }, muted: false, accompanimentActive: false } });
  const answer = await socket.waitForMessage((m) => m.type === "webrtcAnswer" || m.type === "webrtcError", { timeoutMs: 30_000 });
  if (answer.type === "webrtcError") throw new Error(`gateway refused the offer: ${JSON.stringify(answer)}`);
  await peer.setRemoteDescription((answer.payload as { sdp: { type: "answer"; sdp: string } }).sdp);
  const deadline = Date.now() + 30_000;
  while (peer.connectionState !== "connected") {
    if (Date.now() > deadline) throw new Error(`peer stuck in ${peer.connectionState}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return (frame) =>
    track.writeRtp(
      new RtpPacket(
        new RtpHeader({ payloadType, sequenceNumber: frame & 0xffff, timestamp: (frame * FRAME_SAMPLES) >>> 0, ssrc: 1234, marker: true }),
        opus[frame % opus.length]!,
      ),
    );
}

async function join(transport: Transport, url: string, talks: boolean): Promise<void> {
  const socket = await WsClient.open(url);
  await socket.waitForMessage("connected", { timeoutMs: 30_000 });
  await socket.waitForMessage("channelList", { timeoutMs: 30_000 });
  const send = transport === "webrtc" ? await connectPeer(socket) : (frame: number) => socket.sendRaw(pcm[frame % pcm.length]!);
  if (talks) talkers.push(send);
  // The client records every frame, which would only grow this process.
  setInterval(() => {
    if (transport === "ws") received += socket.frames.filter((frame) => frame.kind === "binary").length;
    socket.frames.length = 0;
  }, 200);
}

/** Sends on a fixed 20 ms grid, so a late timer is made up instead of lowering the rate. */
function talk(): void {
  const start = Date.now();
  let frame = 0;
  const tick = () => {
    const due = Math.floor((Date.now() - start) / FRAME_MS);
    for (; frame <= due; frame++) for (const send of talkers) send(frame);
    setTimeout(tick, Math.max(0, start + frame * FRAME_MS - Date.now()));
  };
  tick();
}

const reply = (message: ClientsReply) => process.send!(message);

talk();
process.on("message", (request: ClientsRequest) => {
  if (request.type === "count") {
    reply({ type: "count", received });
    received = 0;
    return;
  }
  join(request.transport, request.url, request.talks).then(
    () => reply({ type: "joined" }),
    (error: unknown) => reply({ type: "failed", error: error instanceof Error ? error.message : JSON.stringify(error) }),
  );
});
process.on("disconnect", () => process.exit(0));
