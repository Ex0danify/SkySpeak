import type { ScreenShareStreamDescription, ScreenShareViewerDescription } from "@protocol";
import type { ScreenShareStream, ScreenShareViewer } from "@/features/screenShare/screenShareTypes";

/** Viewer names come from TeamSpeak, so the list and its texts are clamped. Pure. */
export function normalizeScreenShareViewers(viewers: readonly ScreenShareViewerDescription[]): ScreenShareViewer[] {
  return viewers.slice(0, 64).map((viewer) => ({
    peerId: viewer.peerId.slice(0, 128),
    nickname: viewer.nickname.slice(0, 120),
    ...(viewer.clientId ? { clientId: viewer.clientId } : {}),
  }));
}

export function readScreenShareStream(stream: ScreenShareStreamDescription): ScreenShareStream {
  return { ...stream, viewers: normalizeScreenShareViewers(stream.viewers) };
}
