import type { ClientCommand, MessageCode, SendFrame } from "../../../protocol/index.js";
import type { classifyOperationError } from "../session/voiceFailures.js";

/** Answers a command the gateway will not run. Returns false, as every handler that already answered does. */
export const commandRefusal =
  (command: ClientCommand, send: SendFrame) =>
  (code: MessageCode, message: string): false => {
    send({ type: "error", requestId: command.requestId, error: { code, message, recoverable: false } });
    return false;
  };

/** Answers a command that was run and failed. */
export function sendOperationFailure(command: ClientCommand, send: SendFrame, failure: ReturnType<typeof classifyOperationError>): void {
  const { code, message, params } = failure;
  send({
    type: "error",
    requestId: command.requestId,
    error: { code, message, ...(params ? { params } : {}), recoverable: false },
  });
}
