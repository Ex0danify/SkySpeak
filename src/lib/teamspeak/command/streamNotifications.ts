import type { CommandRow } from "../wire/commandRows.js";
import { parseU16 } from "../wire/commandValues.js";

// What TeamSpeak 6 tells a client about streams.

interface AnnouncedStream {
  streamId: string;
  clientId: number;
  name: string | undefined;
  audio: boolean;
}

/** `clientId` is the client the notification is about, `json` is what another client signalled, as it is. */
export type StreamNotification =
  /** Announced to the channel. */
  | ({ kind: "started" } & AnnouncedStream)
  /** The answer to `requeststreaminfo`. */
  | ({ kind: "info" } & AnnouncedStream)
  | { kind: "stopped"; streamId: string }
  | { kind: "joinRequest"; streamId: string; clientId: number }
  | { kind: "clientLeft"; streamId: string; clientId: number }
  | { kind: "joinResponse"; streamId: string; offer: string }
  | { kind: "signaling"; streamId: string; clientId: number | undefined; json: string };

const KINDS = new Map<string, StreamNotification["kind"]>([
  ["notifystreamstarted", "started"],
  ["notifystreaminfo", "info"],
  ["notifystreamstopped", "stopped"],
  ["notifyjoinstreamrequest", "joinRequest"],
  ["notifystreamclientleft", "clientLeft"],
  ["notifyrespondjoinstreamrequest", "joinResponse"],
  ["notifystreamsignaling", "signaling"],
]);

/** Undefined for another notification, and for a row that misses what its kind needs. */
export function parseStreamNotification(name: string, row: CommandRow): StreamNotification | undefined {
  const kind = KINDS.get(name);
  const streamId = row.id || row.stream_id;
  if (!kind || !streamId) return undefined;
  // No client has the id 0.
  const clientId = parseU16(row.clid) || undefined;

  switch (kind) {
    case "stopped":
      return { kind, streamId };
    case "joinResponse":
      return { kind, streamId, offer: row.offer || "" };
    case "signaling":
      return { kind, streamId, clientId, json: row.json || row.data || "" };
    default:
      return clientId ? aboutClient(kind, streamId, clientId, row) : undefined;
  }
}

function aboutClient(
  kind: "started" | "info" | "joinRequest" | "clientLeft",
  streamId: string,
  clientId: number,
  row: CommandRow,
): StreamNotification {
  if (kind === "joinRequest" || kind === "clientLeft") return { kind, streamId, clientId };
  return { kind, streamId, clientId, name: row.name || undefined, audio: row.audio === "1" };
}
