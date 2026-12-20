/**
 * Screen share signaling for browser and native TS peers. Media never passes through here, the gateway only
 * authenticates the TS session and relays SDP and ICE. The ICE servers are for candidate discovery only.
 */

import type { MessageCode, ScreenShareMessage, ScreenSharePeerSignal } from "../../protocol/index.js";
import { isRecord } from "../../shared/typeGuards.js";

export type ScreenShareMessageParseResult = ScreenShareMessage | { error: { code: MessageCode; message: string } };

const MAX_STREAM_ID_LENGTH = 128;
const MAX_PEER_ID_LENGTH = 128;
const MAX_NAME_LENGTH = 120;
const MAX_SDP_LENGTH = 256 * 1024;
const MAX_CANDIDATE_LENGTH = 8 * 1024;

export function parseScreenShareMessage(raw: string): ScreenShareMessageParseResult | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value) || typeof value.type !== "string" || !value.type.startsWith("screenShare")) return null;
  const requestId = parseRequestId(value.requestId);
  if (requestId === false) return invalid("INVALID_SCREEN_SHARE_REQUEST", "Screen share request id is invalid");

  switch (value.type) {
    case "screenShareList":
      return { type: "screenShareList" };
    case "screenShareStart": {
      const name = value.name === undefined ? undefined : parseName(value.name);
      if (name === false) return invalid("INVALID_SCREEN_SHARE_NAME", "Screen share name is invalid");
      if (value.audio !== undefined && typeof value.audio !== "boolean")
        return invalid("INVALID_SCREEN_SHARE_AUDIO", "Share audio option is invalid");
      return {
        type: "screenShareStart",
        ...(requestId ? { requestId } : {}),
        ...(name ? { name } : {}),
        ...(value.audio === true ? { audio: true } : {}),
      };
    }
    case "screenShareStop":
    case "screenShareJoin":
    case "screenShareLeave": {
      const streamId = parseIdentifier(value.streamId, MAX_STREAM_ID_LENGTH);
      if (!streamId) return invalid("INVALID_SCREEN_SHARE_STREAM", "Screen share id is invalid");
      return {
        type: value.type,
        ...(requestId ? { requestId } : {}),
        streamId,
      };
    }
    case "screenShareSignal": {
      const streamId = parseIdentifier(value.streamId, MAX_STREAM_ID_LENGTH);
      const targetPeerId = parseIdentifier(value.targetPeerId, MAX_PEER_ID_LENGTH);
      const signal = parseSignal(value.signal);
      if (!streamId) return invalid("INVALID_SCREEN_SHARE_STREAM", "Screen share id is invalid");
      if (!targetPeerId) return invalid("INVALID_SCREEN_SHARE_PEER", "Screen share peer is invalid");
      if (!signal) return invalid("INVALID_SCREEN_SHARE_SIGNAL", "Screen share signal is invalid");
      return { type: "screenShareSignal", streamId, targetPeerId, signal };
    }
    default:
      return invalid("UNKNOWN_SCREEN_SHARE_MESSAGE", "Unsupported screen share message");
  }
}

function parseSignal(value: unknown): ScreenSharePeerSignal | null {
  if (!isRecord(value) || typeof value.kind !== "string") return null;
  if (value.kind === "close") return { kind: "close" };
  if (value.kind === "offer" || value.kind === "answer") {
    if (typeof value.sdp !== "string" || value.sdp.length === 0 || value.sdp.length > MAX_SDP_LENGTH) return null;
    return { kind: value.kind, sdp: value.sdp };
  }
  if (value.kind !== "iceCandidate" || typeof value.candidate !== "string" || value.candidate.length > MAX_CANDIDATE_LENGTH) return null;
  if (value.sdpMid !== undefined && value.sdpMid !== null && typeof value.sdpMid !== "string") return null;
  const sdpMLineIndex = value.sdpMLineIndex;
  if (
    sdpMLineIndex !== undefined &&
    sdpMLineIndex !== null &&
    (typeof sdpMLineIndex !== "number" || !Number.isInteger(sdpMLineIndex) || sdpMLineIndex < 0 || sdpMLineIndex > 255)
  )
    return null;
  return {
    kind: "iceCandidate",
    candidate: value.candidate,
    ...(value.sdpMid === null || typeof value.sdpMid === "string" ? { sdpMid: value.sdpMid } : {}),
    ...(sdpMLineIndex === null || typeof sdpMLineIndex === "number" ? { sdpMLineIndex } : {}),
  };
}

function parseRequestId(value: unknown): string | undefined | false {
  if (value === undefined) return undefined;
  return typeof value === "string" && value.length > 0 && value.length <= 64 ? value : false;
}

function parseName(value: unknown): string | false {
  if (typeof value !== "string") return false;
  const name = value.trim();
  return name.length > 0 && name.length <= MAX_NAME_LENGTH ? name : false;
}

function parseIdentifier(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > maxLength) return null;
  return value;
}

function invalid(code: MessageCode, message: string): { error: { code: MessageCode; message: string } } {
  return { error: { code, message } };
}
