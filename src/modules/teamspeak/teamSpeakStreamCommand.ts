import { buildCommand, type CommandRequest } from "../../lib/teamspeak/index.js";
import type { Logger } from "../../infra/logging/logger.js";
import type { SendOptions, TSBackend } from "./teamSpeakBackend.js";

export type StreamCommand = CommandRequest;

const ACKNOWLEDGED_STREAM_COMMANDS = new Set(["stopstream", "removeclientfromstream"]);

/**
 * Send a protocol command whose answer arrives later as a notification (setupstream etc).
 * Only the trusted stream adapter builds these, never the browser. Stream cleanup is the exception:
 * it waits for the server's acknowledgement and is retried after a flood refusal, so a failed
 * cleanup shows up in the log instead of leaving a ghost stream or viewer behind.
 */
export async function sendStreamCommand(
  backend: Pick<TSBackend, "command" | "send">,
  logger: Logger,
  command: StreamCommand,
  options?: SendOptions,
): Promise<void> {
  if (!ACKNOWLEDGED_STREAM_COMMANDS.has(command.name)) {
    await backend.send(buildCommand(command.name, command.params), options);
    return;
  }
  try {
    await backend.command(command, 5000, "background");
  } catch (error: unknown) {
    logger.warn({ command: command.name, err: error }, "TeamSpeak stream cleanup command failed");
    throw error;
  }
}
