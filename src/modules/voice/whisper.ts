import type { ClientCommand, CommandOf, MessageCode, SendFrame } from "../../protocol/index.js";

/** Who the visitor can whisper to, and whether the microphone goes there right now. Never active without a target. */
export interface WhisperState {
  targetIds: Set<number>;
  active: boolean;
}

export function clearWhisper(whisper: WhisperState): void {
  whisper.targetIds.clear();
  whisper.active = false;
}

/** The clients the microphone goes to, null while it goes to the channel. */
export const whisperRecipients = (whisper: WhisperState): number[] | null =>
  whisper.active && whisper.targetIds.size ? [...whisper.targetIds] : null;

export const whisperTargetsFrame = (whisper: WhisperState, targetIds = [...whisper.targetIds]) =>
  ({ type: "whisperTargets", targetIds, active: whisper.active }) as const;

/** Forgets the targets that can no longer be whispered to and says whether there were any. */
export function pruneWhisperTargets(whisper: WhisperState, isReachable: (clientId: number) => boolean): boolean {
  const before = whisper.targetIds.size;
  for (const clientId of whisper.targetIds) {
    if (!isReachable(clientId)) whisper.targetIds.delete(clientId);
  }
  if (!whisper.targetIds.size) whisper.active = false;
  return whisper.targetIds.size !== before;
}

type WhisperCommand = CommandOf<"setWhisperTargets" | "setWhisperActive">;

const WHISPER_TYPES: ReadonlySet<ClientCommand["type"]> = new Set<WhisperCommand["type"]>(["setWhisperTargets", "setWhisperActive"]);

export const isWhisperCommand = (command: ClientCommand): command is WhisperCommand => WHISPER_TYPES.has(command.type);

/** The part of a web client the whisper commands need. */
interface Whisperer {
  whisper: WhisperState;
  members: ReadonlyMap<number, unknown>;
  tsClient: { getClientId(): number };
}

/** Returns false when it answered with an error instead of changing the whisper state. */
export function runWhisperCommand(entry: Whisperer, command: WhisperCommand, send: SendFrame): boolean {
  const refuse = (code: MessageCode, message: string): false => {
    send({ type: "error", requestId: command.requestId, error: { code, message, recoverable: false } });
    return false;
  };
  const { whisper } = entry;
  if (command.type === "setWhisperTargets") {
    const { targetIds } = command.payload;
    const selfId = entry.tsClient.getClientId();
    if (targetIds.some((clientId) => clientId === selfId || !entry.members.has(clientId))) {
      return refuse("CLIENT_NOT_FOUND", "Client is offline or not visible");
    }
    whisper.targetIds = new Set(targetIds);
    if (!whisper.targetIds.size) whisper.active = false;
  } else {
    const { active } = command.payload;
    if (active && !whisper.targetIds.size) return refuse("NO_WHISPER_TARGETS", "Select whisper targets first");
    whisper.active = active;
  }
  send(whisperTargetsFrame(whisper));
  return true;
}
