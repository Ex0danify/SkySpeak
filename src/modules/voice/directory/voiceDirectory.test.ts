import { describe, expect, it, vi } from "vitest";
import type { TSDirectorySnapshot } from "../../teamspeak/index.js";
import type { VoiceConnection } from "../voiceTypes.js";
import { refreshDirectory } from "./voiceDirectory.js";

const channel = (id: bigint, name: string) => ({ id, parentId: 0n, order: id, name, topic: "" });

describe("refreshDirectory", () => {
  it("places our own client, missing from the snapshot, by the id and channel of the TS client", () => {
    const snapshot = { channels: [channel(1n, "Lobby"), channel(5n, "Room")], clients: [] } as unknown as TSDirectorySnapshot;
    const ctx = {
      entry: {
        nickname: "alice",
        channelTree: [],
        members: new Map(),
        icons: { avatars: new Map() },
        whisper: { targetIds: new Set(), active: false },
        permissions: { canSpeak: true },
      },
      state: { initialStateSent: false },
      directory: { getSnapshot: () => snapshot },
      tsClient: { getClientId: () => 9, getChannelId: () => 5n, canSpeak: () => true },
      send: vi.fn(),
    } as unknown as VoiceConnection;

    refreshDirectory(ctx);

    expect(ctx.entry.channelTree.map((room) => room.members.map((member) => member.id))).toEqual([[], [9]]);
  });
});
