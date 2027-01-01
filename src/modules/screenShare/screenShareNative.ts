import { isRecord } from "../../shared/typeGuards.js";
import { formatTSTarget, tsTargetKey } from "../../shared/teamSpeakTarget.js";
import { requestStreamInfo } from "../teamspeak/index.js";
import type { ScreenSharePeerSignal } from "../../protocol/index.js";
import type { ScreenShareHub } from "./screenShareHub.js";
import type { ScreenShareParticipant } from "./screenShareTypes.js";

// Screen share sits below voice and cannot import it, so this is a private copy of its parseNumber.
function parseNumber(value: string | undefined): number | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export function nativeViewerPeerId(clientId: number): string {
  return `ts-viewer-${clientId}`;
}

export function parseNativeViewerPeerId(peerId: string): number | undefined {
  const match = /^ts-viewer-(\d+)$/.exec(peerId);
  if (!match) return undefined;
  return parseNumber(match[1]);
}

export function parseStreamSignalPayload(raw: string): { cmd: string; args: Record<string, unknown> } | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || typeof value.cmd !== "string" || !isRecord(value.args)) return null;
    return { cmd: value.cmd, args: value.args };
  } catch {
    return null;
  }
}

export function toBrowserScreenSignal(payload: { cmd: string; args: Record<string, unknown> }): ScreenSharePeerSignal | null {
  const args = payload.args;
  // A native TS share source wraps its first SDP in joinResponse after accepting a viewer. The
  // browser expects a normal offer, without this mapping the viewer waits forever.
  if (payload.cmd === "joinResponse") {
    const decision = args.decision;
    if (decision === false || decision === 0 || decision === "0") return { kind: "close" };
    const sdp = typeof args.offer === "string" ? args.offer : typeof args.sdp === "string" ? args.sdp : "";
    return sdp ? { kind: "offer", sdp } : null;
  }
  if (payload.cmd === "offer" || payload.cmd === "reconnectOffer") {
    const sdp = typeof args.offer === "string" ? args.offer : typeof args.sdp === "string" ? args.sdp : "";
    return sdp ? { kind: "offer", sdp } : null;
  }
  if (payload.cmd === "answer") {
    const sdp = typeof args.answer === "string" ? args.answer : typeof args.sdp === "string" ? args.sdp : "";
    return sdp ? { kind: "answer", sdp } : null;
  }
  if (payload.cmd === "iceCandidate") {
    const candidate = typeof args.sdp === "string" ? args.sdp : typeof args.candidate === "string" ? args.candidate : "";
    if (!candidate) return null;
    return {
      kind: "iceCandidate",
      candidate,
      ...(typeof args.mid === "string" ? { sdpMid: args.mid } : {}),
      ...(typeof args.mLine === "number" ? { sdpMLineIndex: args.mLine } : {}),
    };
  }
  return null;
}

/**
 * A session can connect after a native stream started, and 'ts6' does not replay it.
 * Ask each visible client once per target and let the stream notification announce it.
 */
export async function discoverExistingTSStreams(hub: ScreenShareHub, entry: ScreenShareParticipant): Promise<void> {
  const targetKey = tsTargetKey(entry.target);
  if (hub.screenStreamDiscoveryTargets.has(targetKey)) return;
  hub.screenStreamDiscoveryTargets.add(targetKey);
  // A scan cut short by this session going away must not count as done for the target.
  let completed = false;
  try {
    completed = await queryStreamInfo(hub, entry);
  } finally {
    if (!completed) hub.screenStreamDiscoveryTargets.delete(targetKey);
  }
}

/** Resolves true when every visible client was asked, false when the session dropped out before that. */
async function queryStreamInfo(hub: ScreenShareHub, entry: ScreenShareParticipant): Promise<boolean> {
  const clientIds = [...entry.members.keys()].filter((clientId) => Number.isInteger(clientId) && clientId > 0);
  for (const clientId of clientIds) {
    if (!entry.tsClient.isConnected()) return false;
    try {
      await entry.tsClient.sendProtocolCommand(requestStreamInfo(clientId));
    } catch (error: unknown) {
      hub.host.logger.debug(
        {
          target: formatTSTarget(entry.target),
          clientId,
          err: error,
        },
        "Could not query existing TeamSpeak screen stream",
      );
    }
  }
  return true;
}
