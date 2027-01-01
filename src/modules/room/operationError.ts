import { TSErrorId, tsServerErrorCode } from "../teamspeak/index.js";
import type { MessageCode, MessageParams } from "../../protocol/index.js";
import { isRecord } from "../../shared/typeGuards.js";

type Classified = { code: MessageCode; message: string };

const NO_PERMISSION: Classified = { code: "PERMISSION_DENIED", message: "You do not have permission to do this" };
const PASSWORD_REQUIRED: Classified = { code: "CHANNEL_PASSWORD_REQUIRED", message: "This channel requires a password" };
const CHANNEL_FULL: Classified = { code: "CHANNEL_FULL", message: "This channel is full" };
// The channel was deleted after the tree the session had.
const CHANNEL_NOT_FOUND: Classified = { code: "CHANNEL_NOT_FOUND", message: "Target channel is unavailable" };

/** What a server error id stands for. An id without an entry is left to the keyword rules. */
const BY_SERVER_CODE = new Map<string, Classified>([
  ["identity_security_level_too_low", NO_PERMISSION],
  ["channel_password_required", PASSWORD_REQUIRED],
  ["server_full", CHANNEL_FULL],
  ["client_version_outdated", { code: "CLIENT_VERSION_OUTDATED", message: "Client version is too old, the server rejected the operation" }],
  ["nickname_in_use", { code: "NICKNAME_IN_USE", message: "This nickname is already in use" }],
  ["invalid_nickname", { code: "INVALID_NICKNAME", message: "Nickname must be 3 to 30 characters long" }],
  ["flooding", { code: "FLOOD_PROTECTION", message: "Too many requests, try again later" }],
  ["banned", { code: "BANNED", message: "You are banned from this server" }],
  [
    "connection_initialisation_failed",
    { code: "CONNECTION_INITIALISATION_FAILED", message: "TeamSpeak server could not finish connection initialisation, try again later" },
  ],
]);

/** Server error ids that have no gateway error code of their own. */
const BY_ERROR_ID = new Map<number, Classified>([
  [TSErrorId.permissionsClientInsufficient, NO_PERMISSION],
  [TSErrorId.channelInvalidId, CHANNEL_NOT_FOUND],
]);

/** Tried in this order against the lower case error text. */
const BY_KEYWORD: ReadonlyArray<readonly [RegExp, Classified]> = [
  [/permission|not permitted|insufficient|i_permission/, NO_PERMISSION],
  [/invalid\s*channel\s*id/, CHANNEL_NOT_FOUND],
  [/channel.*(password|password.*required)|invalid.*password|i_channel_password/, PASSWORD_REQUIRED],
  [/already member/, { code: "ALREADY_IN_CHANNEL", message: "You are already in this channel" }],
  [/full|maximum.*clients/, CHANNEL_FULL],
  [/not found|unknown client|invalid client/, { code: "CLIENT_NOT_FOUND", message: "Client is offline or not visible" }],
];

/** A refusal for a missing permission names it when the server gave its id and we know the name. */
export function classifyOperationError(
  error: unknown,
  fallbackCode: MessageCode,
  fallbackMessage: string,
  permissionName?: (id: number) => string | undefined,
): { code: MessageCode; message: string; params?: MessageParams } {
  const operation = classifyCode(error) ?? { code: fallbackCode, message: fallbackMessage };
  const id = isRecord(error) ? error.failedPermissionId : undefined;
  const permission = operation.code === "PERMISSION_DENIED" && typeof id === "number" ? permissionName?.(id) : undefined;
  return permission ? { ...operation, params: { permission } } : operation;
}

function classifyCode(error: unknown): Classified | undefined {
  const normalized = (error instanceof Error ? error.message : String(error)).toLowerCase();
  // A server error id is authoritative when the SDK kept it, so it goes before the keyword rules
  // instead of guessing from prose.
  const fieldId = isRecord(error) ? (error.id ?? error.code) : undefined;
  const textId = /\bid[\s=:]*(\d{3,5})\b/.exec(normalized)?.[1];
  const serverCode = tsServerErrorCode(fieldId) ?? tsServerErrorCode(textId);
  return (
    BY_SERVER_CODE.get(serverCode ?? "") ??
    BY_ERROR_ID.get(Number(fieldId)) ??
    BY_ERROR_ID.get(Number(textId)) ??
    BY_KEYWORD.find(([pattern]) => pattern.test(normalized))?.[1]
  );
}
