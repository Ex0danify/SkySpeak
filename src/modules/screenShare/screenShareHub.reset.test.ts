import { describe, expect, it } from "vitest";
import { ScreenShareHub, screenStreamKey, type ScreenStreamRecord } from "./screenShareHub.js";
import type { ScreenShareHost } from "./screenShareTypes.js";

const host = { getParticipant: () => undefined, participants: () => [], getIceServers: () => [] } as unknown as ScreenShareHost;

describe("ScreenShareHub.reset", () => {
  it("forgets every stream, discovery mark and queued signal", () => {
    const hub = new ScreenShareHub(host);
    const stream = {
      streamId: "a",
      targetKey: "ts:9987",
      viewerEntryIds: new Set(),
      nativeViewerClids: new Set(),
    } as unknown as ScreenStreamRecord;
    hub.screenStreams.set(screenStreamKey(stream.targetKey, stream.streamId), stream);
    hub.screenStreamDiscoveryTargets.add(stream.targetKey);
    const queued = hub.signalSendOptions(stream, "viewer", 7).signal!;

    hub.reset();

    expect(hub.screenStreams.size).toBe(0);
    expect(hub.screenStreamDiscoveryTargets.size).toBe(0);
    expect(queued.aborted).toBe(true);
    expect(hub.signalSendOptions(stream, "viewer", 7).signal!.aborted).toBe(false);
  });

  it("is safe to call on an empty hub", () => {
    expect(() => new ScreenShareHub(host).reset()).not.toThrow();
  });
});
