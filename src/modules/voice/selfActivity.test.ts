import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VoiceConnection } from "./voiceTypes.js";
import { reportSelfActivity, syncChatState, syncPermissions, syncTalkState } from "./selfActivity.js";

function connection(overrides: { canSpeak?: boolean; connected?: boolean; initialStateSent?: boolean } = {}) {
  const send = vi.fn();
  const allowed = { channel: true, server: true };
  const tsClient = {
    canSpeak: vi.fn(() => overrides.canSpeak ?? true),
    isConnected: vi.fn(() => overrides.connected ?? true),
    canSendText: vi.fn((scope: "channel" | "server") => allowed[scope]),
    permissions: vi.fn(() => [{ name: "b_client_channel_textmessage_send", value: 1 }]),
    getClientId: vi.fn(() => 9),
  };
  const ctx = {
    entry: { selfActivityAt: 0, permissions: { canSpeak: true, canWriteChannel: true, canWriteServer: true, sent: "" } },
    state: { initialStateSent: overrides.initialStateSent ?? true },
    tsClient,
    send,
  } as unknown as VoiceConnection;
  return { ctx, send, tsClient, allowed };
}

describe("reportSelfActivity", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("reports the own client as speaking, at most every 100 ms", () => {
    const { ctx, send } = connection();
    reportSelfActivity(ctx);
    reportSelfActivity(ctx);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ type: "voiceActivity", clientIds: [9] });
    vi.advanceTimersByTime(100);
    reportSelfActivity(ctx);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("stays silent while the channel drops our voice", () => {
    const { ctx, send } = connection({ canSpeak: false });
    reportSelfActivity(ctx);
    expect(send).not.toHaveBeenCalled();
  });

  it("stays silent while TeamSpeak is not connected", () => {
    const { ctx, send } = connection({ connected: false });
    reportSelfActivity(ctx);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("syncTalkState", () => {
  it("tells the browser only when the talk right changes", () => {
    const { ctx, send, tsClient } = connection();
    syncTalkState(ctx);
    expect(send).not.toHaveBeenCalled();
    tsClient.canSpeak.mockReturnValue(false);
    syncTalkState(ctx);
    syncTalkState(ctx);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ type: "talkState", canSpeak: false });
    tsClient.canSpeak.mockReturnValue(true);
    syncTalkState(ctx);
    expect(send).toHaveBeenLastCalledWith({ type: "talkState", canSpeak: true });
  });

  it("keeps the state for the connected message before the initial state went out", () => {
    const { ctx, send, tsClient } = connection({ initialStateSent: false });
    tsClient.canSpeak.mockReturnValue(false);
    syncTalkState(ctx);
    expect(send).not.toHaveBeenCalled();
    expect(ctx.entry.permissions.canSpeak).toBe(false);
  });
});

describe("syncChatState", () => {
  it("tells the browser only when a write right changes", () => {
    const { ctx, send, allowed } = connection();
    syncChatState(ctx);
    expect(send).not.toHaveBeenCalled();
    allowed.server = false;
    syncChatState(ctx);
    syncChatState(ctx);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ type: "chatState", canWriteChannel: true, canWriteServer: false });
    allowed.channel = false;
    syncChatState(ctx);
    expect(send).toHaveBeenLastCalledWith({ type: "chatState", canWriteChannel: false, canWriteServer: false });
  });

  it("reports a right that came back", () => {
    const { ctx, send, allowed } = connection();
    allowed.channel = false;
    syncChatState(ctx);
    allowed.channel = true;
    syncChatState(ctx);
    expect(send).toHaveBeenLastCalledWith({ type: "chatState", canWriteChannel: true, canWriteServer: true });
  });

  it("keeps the state for the connected message before the initial state went out", () => {
    const { ctx, send, allowed } = connection({ initialStateSent: false });
    allowed.server = false;
    syncChatState(ctx);
    expect(send).not.toHaveBeenCalled();
    expect(ctx.entry.permissions).toMatchObject({ canWriteChannel: true, canWriteServer: false });
  });
});

describe("syncPermissions", () => {
  it("sends the list once and again only when it changes", () => {
    const { ctx, send, tsClient } = connection();
    syncPermissions(ctx);
    syncPermissions(ctx);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ type: "permissions", entries: [{ name: "b_client_channel_textmessage_send", value: 1 }] });
    tsClient.permissions.mockReturnValue([{ name: "b_client_channel_textmessage_send", value: 0 }]);
    syncPermissions(ctx);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("waits for the initial state, the connected message comes first", () => {
    const { ctx, send } = connection({ initialStateSent: false });
    syncPermissions(ctx);
    expect(send).not.toHaveBeenCalled();
  });
});
