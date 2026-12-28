import { channelSubscribeAll, clientMove, TeamSpeakServerError } from "../../lib/teamspeak/index.js";
import type { Logger } from "../../infra/logging/logger.js";
import type { TeamSpeakBackend } from "./teamSpeakBackend.js";

export interface InitialSyncOptions {
  clientId: number;
  logger: Logger;
  /** 0n on the first connect. Read when needed, because the server may report a move of ours during the sync. */
  preferredChannelId: () => bigint;
}

/**
 * Runs once the server welcomed us: subscribes to every channel, loads the directory and moves back
 * to the preferred channel. A failed step is logged and does not fail the connect.
 * Resolves with the channel to prefer from now on.
 */
export async function runInitialSync(backend: TeamSpeakBackend, options: InitialSyncOptions): Promise<bigint> {
  await subscribeAll(backend, options.logger);
  await syncDirectory(backend, options.logger);
  return restorePreferredChannel(backend, options);
}

async function subscribeAll(backend: TeamSpeakBackend, logger: Logger): Promise<void> {
  try {
    // Native clients subscribe to the whole channel tree after welcome. Without it members
    // vanish from the list as soon as they leave our channel.
    await backend.command(channelSubscribeAll(), 5000, "background");
  } catch (error: unknown) {
    logger.warn({ err: error }, "Could not subscribe to all TeamSpeak channels");
  }
}

async function syncDirectory(backend: TeamSpeakBackend, logger: Logger): Promise<void> {
  try {
    await backend.syncDirectory();
  } catch (error: unknown) {
    logger.warn(
      {
        failureCode: "DIRECTORY_SNAPSHOT_UNAVAILABLE",
        err: error,
        failedPermissionId: error instanceof TeamSpeakServerError ? error.failedPermissionId : undefined,
      },
      "TeamSpeak directory snapshot unavailable",
    );
  }
}

async function restorePreferredChannel(backend: TeamSpeakBackend, options: InitialSyncOptions): Promise<bigint> {
  const preferred = options.preferredChannelId();
  const connected = backend.channelId();
  if (preferred === 0n) return connected;
  if (connected === preferred) return preferred;
  try {
    await backend.command(clientMove({ clientId: options.clientId, channelId: preferred }));
    return options.preferredChannelId();
  } catch (error: unknown) {
    // The old channel may be gone or off limits, the server already put us in the default channel.
    options.logger.info({ channelId: preferred.toString(), err: error }, "Previous TeamSpeak channel could not be restored");
    return backend.channelId();
  }
}
