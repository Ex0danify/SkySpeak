import { pingTSSession } from "../../relay/index.js";
import type { LinkPreviewService } from "../../linkPreview/index.js";
import type { ClientCommandType, CommandOf, SendFrame, ClientCommand } from "../../../protocol/index.js";
import { classifyOperationError } from "../session/voiceFailures.js";
import type { WebClientEntry } from "../voiceTypes.js";
import { runWhisperCommand } from "../whisper.js";
import { runChannelCommand } from "./voiceChannels.js";
import { handleLinkPreview } from "./voiceLinkPreview.js";
import { pokeClient, sendChannelMessage, sendPrivateMessage, sendServerMessage } from "./voiceMessaging.js";
import { runModeration } from "./voiceModeration.js";
import { moveOtherClient, switchOwnChannel } from "./voiceMoves.js";
import { sendOperationFailure } from "./voiceRefusal.js";

/** Runs one command. Returns false when it has already answered, so that no `commandCompleted` follows. */
type CommandHandler<K extends ClientCommandType> = (
  entry: WebClientEntry,
  command: CommandOf<K>,
  send: SendFrame,
  linkPreviews?: LinkPreviewService,
) => boolean | Promise<boolean>;

async function probeLatency(entry: WebClientEntry, command: CommandOf<"latencyProbe">, send: SendFrame): Promise<void> {
  const { sequence } = command.payload;
  const now = Date.now();
  if (now - entry.lastLatencyProbeAt < 150) return;
  entry.lastLatencyProbeAt = now;
  const result = await pingTSSession((request, timeoutMs) => entry.tsClient.execCommandWithResponse(request, timeoutMs));
  send({
    type: "latencyPong",
    sequence,
    teamSpeakLatencyMs: result.latencyMs,
    teamSpeakReachable: result.ok,
    teamSpeakErrorCode: result.errorCode ?? null,
  });
}

const HANDLERS = {
  getLinkPreview: async (entry, command, send, linkPreviews) => {
    await handleLinkPreview(entry, command, send, linkPreviews);
    return false;
  },
  latencyProbe: async (entry, command, send) => {
    await probeLatency(entry, command, send);
    return false;
  },
  // Only on request, so a temporary identity's private key never leaves the gateway unless the user asks for it.
  getIdentity: (entry, command, send) => {
    send({ type: "identity", requestId: command.requestId, identity: entry.tsClient.getIdentityString() });
    return false;
  },
  switchChannel: switchOwnChannel,
  moveClient: moveOtherClient,
  sendTextMessage: sendChannelMessage,
  sendServerMessage,
  sendPrivateMessage,
  poke: pokeClient,
  kickClient: runModeration,
  banClient: runModeration,
  setServerGroup: runModeration,
  setChannelGroup: runModeration,
  createChannel: runChannelCommand,
  editChannel: runChannelCommand,
  moveChannel: runChannelCommand,
  deleteChannel: runChannelCommand,
  getChannelDetails: runChannelCommand,
  setWhisperTargets: runWhisperCommand,
  setWhisperActive: runWhisperCommand,
  setAway: async (entry, command) => {
    await entry.tsClient.setAway(command.payload.away, command.payload.message?.trim() ?? "");
    return true;
  },
  setNickname: async (entry, command) => {
    const nickname = command.payload.nickname.trim();
    await entry.tsClient.setNickname(nickname);
    entry.nickname = nickname;
    return true;
  },
  setMicrophoneMuted: async (entry, command) => {
    const { muted } = command.payload;
    await entry.tsClient.setInputMuted(muted);
    entry.webrtc?.setMicrophoneMuted(muted);
    return true;
  },
  setOutputMuted: async (entry, command) => {
    await entry.tsClient.setOutputMuted(command.payload.muted);
    return true;
  },
  setAccompanimentActive: async (entry, command) => {
    const { active } = command.payload;
    entry.webrtc?.setAccompanimentActive(active);
    await entry.tsClient.setAccompanimentActive(active);
    return true;
  },
  setMemberVolume: (entry, command) => {
    entry.webrtc?.mixer.setMemberVolume(command.payload.clientId, command.payload.volume);
    return true;
  },
} satisfies { [K in ClientCommandType]: CommandHandler<K> };

export async function handleCommand(
  entry: WebClientEntry,
  command: ClientCommand,
  send: SendFrame,
  linkPreviews?: LinkPreviewService,
): Promise<void> {
  // The table pairs every type with its own command, which TypeScript cannot follow through the lookup.
  const handler = HANDLERS[command.type] as CommandHandler<ClientCommandType>;
  try {
    const completed = await handler(entry, command, send, linkPreviews);
    if (completed && command.requestId) send({ type: "commandCompleted", requestId: command.requestId });
  } catch (error: unknown) {
    const failure = classifyOperationError(error, "OPERATION_FAILED", "Operation failed", (id) => entry.tsClient.permissionName(id));
    sendOperationFailure(command, send, failure);
  }
}
