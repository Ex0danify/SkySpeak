import { formatTSTarget, tsTargetKey } from "../../shared/teamSpeakTarget.js";
import type { StreamNotification } from "../teamspeak/index.js";
import { screenStreamKey, type ScreenShareHub, type ScreenStreamRecord } from "./screenShareHub.js";
import { nativeViewerPeerId, parseStreamSignalPayload, toBrowserScreenSignal } from "./screenShareNative.js";
import type { ScreenShareParticipant } from "./screenShareTypes.js";

type Notified<Kind extends StreamNotification["kind"]> = Extract<StreamNotification, { kind: Kind }>;
type Announcement = Notified<"started" | "info">;
type SignalPayload = NonNullable<ReturnType<typeof parseStreamSignalPayload>>;

export function handleStreamNotification(hub: ScreenShareHub, entry: ScreenShareParticipant, notification: StreamNotification): void {
  switch (notification.kind) {
    case "started":
    case "info":
      announceStream(hub, entry, notification);
      return;
    case "stopped":
      stopStream(hub, entry, notification.streamId);
      return;
    case "joinRequest":
      addNativeViewer(hub, entry, notification);
      return;
    case "clientLeft":
      removeNativeViewer(hub, entry, notification);
      return;
    case "joinResponse":
      signalViewer(hub, entry, notification.streamId, { cmd: "offer", args: { offer: notification.offer } });
      return;
    case "signaling":
      relaySignal(hub, entry, notification);
      return;
  }
}

/** The browser share on this session's target that TeamSpeak knows as `streamId`. */
function findBrowserStream(
  hub: ScreenShareHub,
  entry: ScreenShareParticipant,
  streamId: string,
  accept: (stream: ScreenStreamRecord) => boolean = () => true,
): ScreenStreamRecord | undefined {
  const targetKey = tsTargetKey(entry.target);
  return [...hub.screenStreams.values()].find(
    (stream) => stream.targetKey === targetKey && stream.source === "browser" && stream.tsStreamId === streamId && accept(stream),
  );
}

function addNativeViewer(hub: ScreenShareHub, entry: ScreenShareParticipant, { streamId, clientId }: Notified<"joinRequest">): void {
  const stream = findBrowserStream(hub, entry, streamId, (candidate) => candidate.tsPublisherEntryId === entry.id);
  if (!stream) return;
  stream.nativeViewerClids.add(clientId);
  stream.viewerCount = hub.screenShareViewerCount(stream);
  hub.sendToEntry(stream.ownerEntryId, {
    type: "screenShareNativeViewerJoined",
    streamId: stream.streamId,
    viewerPeerId: nativeViewerPeerId(clientId),
    viewerClientId: clientId,
  });
  hub.broadcastScreenMessage(stream, hub.screenShareViewerCountMessage(stream));
}

function removeNativeViewer(hub: ScreenShareHub, entry: ScreenShareParticipant, { streamId, clientId }: Notified<"clientLeft">): void {
  const stream = findBrowserStream(hub, entry, streamId, (candidate) => candidate.nativeViewerClids.has(clientId));
  if (!stream) return;
  stream.nativeViewerClids.delete(clientId);
  stream.viewerCount = hub.screenShareViewerCount(stream);
  hub.sendToEntry(stream.ownerEntryId, {
    type: "screenShareViewerLeft",
    streamId: stream.streamId,
    viewerPeerId: nativeViewerPeerId(clientId),
  });
  hub.broadcastScreenMessage(stream, hub.screenShareViewerCountMessage(stream));
}

function announceStream(hub: ScreenShareHub, entry: ScreenShareParticipant, announcement: Announcement): void {
  const { streamId, clientId: sourceClientId } = announcement;
  const targetKey = tsTargetKey(entry.target);
  // Every session on the target gets this notification. If it is the browser share of its source
  // client it must not be announced again as a native stream, pairing twice is harmless.
  const browserStream = browserShareOf(hub, targetKey, sourceClientId);
  if (browserStream) {
    browserStream.tsStreamId ??= streamId;
    return;
  }
  const sourceEntry = [...hub.host.participants()].find((candidate) => candidate.tsClient.getClientId() === sourceClientId);
  // The sharer's channel, not the viewer's: a stream announced from the wrong channel would show up for people who cannot join it.
  const sourceChannelId = sourceEntry?.tsClient.getChannelId() ?? hub.channelOfClient(targetKey, sourceClientId);
  if (sourceChannelId === undefined) {
    hub.host.logger.debug(
      { target: formatTSTarget(entry.target), clientId: sourceClientId },
      "Skipped TeamSpeak screen stream, its channel is unknown",
    );
    return;
  }
  storeNativeStream(hub, announcement, targetKey, sourceChannelId);
}

function browserShareOf(hub: ScreenShareHub, targetKey: string, sourceClientId: number): ScreenStreamRecord | undefined {
  const publisher = [...hub.host.participants()].find(
    (candidate) => candidate.target && tsTargetKey(candidate.target) === targetKey && candidate.tsClient.getClientId() === sourceClientId,
  );
  if (!publisher) return undefined;
  return [...hub.screenStreams.values()].find(
    (stream) => stream.targetKey === targetKey && stream.source === "browser" && stream.tsPublisherEntryId === publisher.id,
  );
}

function storeNativeStream(hub: ScreenShareHub, announcement: Announcement, targetKey: string, channelId: bigint): void {
  const { streamId, clientId: sourceClientId, name, audio } = announcement;
  const key = screenStreamKey(targetKey, streamId);
  const current = hub.screenStreams.get(key);
  const stream: ScreenStreamRecord = current ?? {
    streamId,
    source: "teamspeak",
    ownerPeerId: `ts-${sourceClientId}`,
    ownerClientId: sourceClientId,
    ownerNickname: name || `TeamSpeak user ${sourceClientId}`,
    name: name || "TeamSpeak screen share",
    ...(name ? {} : { nameKind: "teamspeakNative" as const }),
    audio,
    createdAt: Date.now(),
    viewerCount: 0,
    viewers: [],
    targetKey,
    channelId,
    ownerEntryId: "",
    viewerEntryIds: new Set(),
    nativeViewerClids: new Set(),
    sourceClientId,
  };
  stream.sourceClientId = sourceClientId;
  stream.ownerNickname = name || stream.ownerNickname;
  stream.name = name || stream.name;
  if (name) delete stream.nameKind;
  stream.audio = audio;
  hub.screenStreams.set(key, stream);
  // Every session on the same target sees this notification, only the first one announces a
  // new stream or viewers get duplicate cards.
  if (!current) {
    hub.broadcastScreenMessage(stream, { type: "screenShareStarted", stream: hub.describeScreenStream(stream), owner: false });
  }
}

function stopStream(hub: ScreenShareHub, entry: ScreenShareParticipant, streamId: string): void {
  const stream = hub.screenStreams.get(screenStreamKey(tsTargetKey(entry.target), streamId));
  if (stream) {
    hub.stopScreenStream(stream, "source-stopped");
    return;
  }
  const browserStream = findBrowserStream(hub, entry, streamId);
  if (!browserStream) return;
  browserStream.tsStreamId = undefined;
  browserStream.nativeViewerClids.clear();
  browserStream.viewerCount = hub.screenShareViewerCount(browserStream);
  hub.sendToEntry(browserStream.ownerEntryId, {
    type: "screenShareError",
    code: "SCREEN_SHARE_NATIVE_PUBLISHER_STOPPED",
    message: "The TeamSpeak client screen share channel has stopped; the web share can continue",
  });
  hub.broadcastScreenMessage(browserStream, hub.screenShareViewerCountMessage(browserStream));
}

/** A signal is for the browser share this session publishes, or for the native share it watches. */
function relaySignal(hub: ScreenShareHub, entry: ScreenShareParticipant, notification: Notified<"signaling">): void {
  const { streamId, clientId, json } = notification;
  const browserStream = findBrowserStream(hub, entry, streamId, (candidate) => candidate.tsPublisherEntryId === entry.id);
  if (!browserStream) {
    const payload = parseStreamSignalPayload(json);
    if (payload) signalViewer(hub, entry, streamId, payload);
    return;
  }
  if (!clientId || !browserStream.nativeViewerClids.has(clientId)) return;
  const payload = parseStreamSignalPayload(json);
  const signal = payload && toBrowserScreenSignal(payload);
  if (!signal) return;
  hub.sendToEntry(browserStream.ownerEntryId, {
    type: "screenShareSignal",
    streamId: browserStream.streamId,
    fromPeerId: nativeViewerPeerId(clientId),
    signal,
  });
}

function signalViewer(hub: ScreenShareHub, entry: ScreenShareParticipant, streamId: string, payload: SignalPayload): void {
  const stream = hub.screenStreams.get(screenStreamKey(tsTargetKey(entry.target), streamId));
  if (!stream || stream.source !== "teamspeak" || !stream.viewerEntryIds.has(entry.id)) return;
  const signal = toBrowserScreenSignal(payload);
  if (!signal) return;
  hub.sendToEntry(entry.id, { type: "screenShareSignal", streamId, fromPeerId: stream.ownerPeerId, signal });
}
