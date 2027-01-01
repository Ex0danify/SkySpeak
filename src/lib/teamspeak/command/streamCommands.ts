import { clientId } from "./clientCommands.js";
import type { CommandRequest } from "./commandTracker.js";

// Stream commands of 'ts6'. The server answers most of them with a notification.

/** The reason sent when a stream or a viewer is ended on request. */
const REASON_ENDED = 1;

export interface StreamSetup {
  name: string;
  type: number;
  bitrate: number;
  accessibility: number;
  mode: number;
  /** 0 for no limit. */
  viewerLimit: number;
  audio: boolean;
}

export function setupStream(setup: StreamSetup): CommandRequest {
  return {
    name: "setupstream",
    params: [
      ["name", setup.name],
      ["type", setup.type],
      ["bitrate", setup.bitrate],
      ["accessibility", setup.accessibility],
      ["mode", setup.mode],
      ["viewer_limit", setup.viewerLimit],
      ["audio", setup.audio],
    ],
  };
}

export function stopStream(streamId: string): CommandRequest {
  return {
    name: "stopstream",
    params: [
      ["id", streamId],
      ["reason", REASON_ENDED],
    ],
  };
}

/** `target` is the client that runs the stream. */
export function joinStreamRequest(streamId: string, target: number): CommandRequest {
  return {
    name: "joinstreamrequest",
    params: [
      ["id", streamId],
      ["clid", clientId(target)],
      ["msg", ""],
      ["is_remove", false],
      ["muted", false],
      ["volume", 0],
      ["hidden", false],
    ],
  };
}

export interface JoinStreamResponse {
  streamId: string;
  /** The client that asked to join. */
  clientId: number;
  accept: boolean;
  /** The session description offered to that client. */
  offer: string;
}

export function respondJoinStreamRequest(response: JoinStreamResponse): CommandRequest {
  return {
    name: "respondjoinstreamrequest",
    params: [
      ["id", response.streamId],
      ["clid", clientId(response.clientId)],
      ["msg", ""],
      ["offer", response.offer],
      ["decision", response.accept],
    ],
  };
}

export function removeClientFromStream(streamId: string, target: number): CommandRequest {
  return {
    name: "removeclientfromstream",
    params: [
      ["id", streamId],
      ["clid", clientId(target)],
      ["reason", REASON_ENDED],
    ],
  };
}

/** `json` is passed through to the other client as it is. */
export function streamSignaling(streamId: string, target: number, json: string): CommandRequest {
  return {
    name: "streamsignaling",
    params: [
      ["id", streamId],
      ["clid", clientId(target)],
      ["json", json],
    ],
  };
}

export function requestStreamInfo(target: number): CommandRequest {
  return { name: "requeststreaminfo", params: { clid: clientId(target) } };
}
