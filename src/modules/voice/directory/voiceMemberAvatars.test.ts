import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VoiceConnection } from "../voiceTypes.js";
import { scheduleMemberAvatarRefresh } from "./voiceMemberAvatars.js";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function connection(memberCount: number) {
  const members = new Map(Array.from({ length: memberCount }, (_, id) => [id, { id, uid: `uid-${id}` }]));
  const getClientAvatar = vi.fn(async (_id: number, _uid: string) => ({ data: png }));
  const ctx = {
    entry: { isAlive: true, members, icons: { avatars: new Map() } },
    state: { tsReady: true, avatarRefreshTimer: null, avatarRefreshRunning: false },
    session: { state: "connected" },
    avatarRequests: new Set<string>(),
    tsClient: { getClientAvatar },
    send: vi.fn(),
  };
  return { ctx: ctx as unknown as VoiceConnection, members, getClientAvatar, send: ctx.send };
}

describe("scheduleMemberAvatarRefresh", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("loads 50 members at once and the rest after a pause", async () => {
    const { ctx, getClientAvatar } = connection(51);
    scheduleMemberAvatarRefresh(ctx);
    await vi.advanceTimersByTimeAsync(0);
    expect(getClientAvatar).toHaveBeenCalledTimes(50);
    await vi.advanceTimersByTimeAsync(249);
    expect(getClientAvatar).toHaveBeenCalledTimes(50);
    await vi.advanceTimersByTimeAsync(1);
    expect(getClientAvatar).toHaveBeenCalledTimes(51);
  });

  it("sends nothing for a member who left while their avatar loaded", async () => {
    const { ctx, members, getClientAvatar, send } = connection(1);
    getClientAvatar.mockImplementation(async () => {
      members.clear();
      return { data: png };
    });
    scheduleMemberAvatarRefresh(ctx);
    await vi.advanceTimersByTimeAsync(0);
    expect(getClientAvatar).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
  });
});
