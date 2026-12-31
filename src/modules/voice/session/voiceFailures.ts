import { normalizeTSError } from "../../teamspeak/index.js";
import type { MessageCode, MessageParams, SendFrame } from "../../../protocol/index.js";

export function publicFailureDetail(error: ReturnType<typeof normalizeTSError>): string | undefined {
  const serverMessage = error.diagnostics.serverMessage?.trim();
  const serverId = error.diagnostics.id?.trim();
  const detail = [serverMessage, serverId ? `server error id=${serverId}` : ""].filter(Boolean).join("; ");
  const safe = detail
    // eslint-disable-next-line no-control-regex -- control characters are exactly what is stripped
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
  return safe || undefined;
}

/** How long a ban lasts, for the banner of someone it removed or refuses. Only a ban has it. */
export function banFields(error: ReturnType<typeof normalizeTSError>): { banSeconds?: number } {
  const { banSeconds } = error.diagnostics;
  return banSeconds === undefined ? {} : { banSeconds };
}

/** The level a server asks of the identity it refused, so the browser can offer to raise it. */
export function identityLevelFields(error: ReturnType<typeof normalizeTSError>): { requiredLevel?: number } {
  const { requiredLevel } = error.diagnostics;
  return requiredLevel === undefined ? {} : { requiredLevel };
}

export function sendProtocolError(send: SendFrame, code: MessageCode, message: string, params?: MessageParams): void {
  send({ type: "error", error: { code, message, ...(params ? { params } : {}), recoverable: false } });
}
