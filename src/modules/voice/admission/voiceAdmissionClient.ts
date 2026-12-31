import type { WebSocket } from "ws";
import { TSClient, type IdentityLeaseStore, type TSClientOptions } from "../../teamspeak/index.js";
import type { Logger } from "../../../infra/logging/logger.js";
import type { TsClientVersion } from "../../../config/env.js";
import type { VoiceSessionManager } from "../session/voiceSessionManager.js";
import type { SessionRecorder } from "../session/voiceSessionRecorder.js";
import { GATEWAY_CLOSE } from "../../../protocol/index.js";
import type { JoinRequest } from "./voiceAdmissionRequest.js";
import { sendFrame } from "./sendFrame.js";

export interface ClientDeps {
  logger: Logger;
  sessionManager: VoiceSessionManager;
  identityLeases: IdentityLeaseStore;
  hooks: { sessionRecorder?: SessionRecorder };
  createClient?: (options: TSClientOptions, logger: Logger) => TSClient;
  clientVersion?: TsClientVersion;
}

function clientOptions(deps: ClientDeps, { connection, acceleration }: JoinRequest): TSClientOptions {
  const { target, nickname, serverPassword, identity } = connection;
  return {
    target,
    nickname,
    serverPassword,
    defaultChannel: connection.channel,
    identity,
    ...(acceleration ? { acceleration } : {}),
    ...(deps.clientVersion ? { clientVersion: deps.clientVersion } : {}),
  };
}

/** Creates the TeamSpeak client of a session. On failure it gives the session up, tells the browser and returns null. */
export function createClient(deps: ClientDeps, ws: WebSocket, request: JoinRequest, identityLeaseKey: string): TSClient | null {
  const { entryId } = request;
  try {
    const options = clientOptions(deps, request);
    return deps.createClient ? deps.createClient(options, deps.logger) : new TSClient(options, deps.logger);
  } catch (error: unknown) {
    if (identityLeaseKey) deps.identityLeases.release(identityLeaseKey, entryId);
    deps.logger.error({ err: error, entryId }, "Could not create TeamSpeak client");
    // No cleanup runs for a session that never got a context, so its record is closed here.
    deps.hooks.sessionRecorder?.ended(entryId, {
      reason: "teamSpeak-connect-failed",
      failureCode: "TEAM_SPEAK_CLIENT_UNAVAILABLE",
      durationSeconds: 0,
      audio: null,
    });
    void deps.sessionManager.teardown(entryId, "teamSpeak-connect-failed");
    sendFrame(ws, { type: "connectionFailed", code: "TEAM_SPEAK_CLIENT_UNAVAILABLE", detail: "TeamSpeak client unavailable" });
    ws.close(GATEWAY_CLOSE.CONNECT_FAILED, "TEAM_SPEAK_CLIENT_UNAVAILABLE");
    return null;
  }
}
