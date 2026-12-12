import type { WebRtcDescription } from "./mediaFrames.js";
import type { ChannelType } from "./rosterFrames.js";

/** What a channel is created with or changed to. A key that is absent is left as it is. */
export type ChannelSettings = {
  name?: string;
  /** Empty removes the password. */
  password?: string;
  /** 4 is Opus voice, 5 Opus music. */
  codec?: number;
  /** 0 to 10. */
  codecQuality?: number;
  channelType?: ChannelType;
  /** The default moves here, it cannot be taken away. */
  makeDefault?: true;
  /** null for no limit. */
  maxClients?: number | null;
  neededTalkPower?: number;
  neededJoinPower?: number;
};

/**
 * The payload of every command the browser sends as `{ type, requestId?, payload }`. A command with a `requestId` is
 * answered by `commandCompleted` or `error`, or by its own frame: `channelSwitched`, `channelDetails`, `identity`,
 * `linkPreview`/`linkPreviewError`. `latencyProbe` is answered by `latencyPong` with its sequence.
 */
export interface ClientCommandPayloads {
  switchChannel: { channelId: string; password?: string };
  moveClient: { clientId: number; channelId: string; password?: string };
  sendTextMessage: { message: string };
  sendServerMessage: { message: string };
  sendPrivateMessage: { clientId: number; message: string };
  poke: { clientId: number; message: string };
  kickClient: { clientId: number; scope: "channel" | "server"; message?: string };
  banClient: { clientId: number; seconds: number; message?: string };
  setServerGroup: { clientId: number; groupId: number; assigned: boolean };
  setChannelGroup: { clientId: number; groupId: number };
  /** `order` is the sibling to sit below, the first place without one. The join power needs a channel that exists. */
  createChannel: Omit<ChannelSettings, "neededJoinPower"> & { name: string; parentId?: string; order?: string; neededJoinPower?: never };
  editChannel: ChannelSettings & { channelId: string };
  /** To `parentId`, "0" for the top level. The same parent reorders. */
  moveChannel: { channelId: string; parentId: string; order?: string };
  deleteChannel: { channelId: string };
  getChannelDetails: { channelId: string };
  setAway: { away: boolean; message?: string };
  setNickname: { nickname: string };
  setWhisperTargets: { targetIds: number[] };
  setWhisperActive: { active: boolean };
  setMicrophoneMuted: { muted: boolean };
  setOutputMuted: { muted: boolean };
  setAccompanimentActive: { active: boolean };
  /** 0 to 4, 1 leaves the member as loud as it is. */
  setMemberVolume: { clientId: number; volume: number };
  latencyProbe: { sequence: string };
  /** `full` asks for an image above the inline limit. */
  getLinkPreview: { url: string; full?: boolean };
  getIdentity: Record<string, never>;
}

export type ClientCommandType = keyof ClientCommandPayloads;

export type ClientCommand = {
  [K in ClientCommandType]: { type: K; requestId?: string; payload: ClientCommandPayloads[K] };
}[ClientCommandType];

export type CommandOf<K extends ClientCommandType> = Extract<ClientCommand, { type: K }>;

/** The WebRTC audio frames, outside the command envelope. An offer is answered by `webrtcAnswer` or `webrtcError`. */
export type WebRtcMessage =
  | { type: "webrtcOffer"; payload: { sdp: WebRtcDescription & { type: "offer" }; muted?: boolean; accompanimentActive?: boolean } }
  | { type: "webrtcStop" };
