import type { Logger } from "../../../infra/logging/logger.js";
import { formatTeamSpeakTarget } from "../../../shared/teamSpeakTarget.js";
import type { JoinTicketPayload } from "../../join/index.js";
import type { ConfiguredAccelerationRelay } from "../../relay/index.js";
import type { SessionRecorder } from "./voiceSessionRecorder.js";

export interface ConnectingFacts {
  entryId: string;
  nickname: string;
  clientIp: string;
  channel: string | undefined;
  target: JoinTicketPayload["target"];
  userAgent: string | undefined;
  acceleration: ConfiguredAccelerationRelay | undefined;
}

/** Logs that a browser is connecting and opens its record in the session history. */
export function announceConnecting(logger: Logger, recorder: SessionRecorder | undefined, facts: ConnectingFacts): void {
  const { entryId, nickname, clientIp, acceleration, userAgent } = facts;
  const target = formatTeamSpeakTarget(facts.target);
  const relayTarget = acceleration ? formatTeamSpeakTarget({ host: acceleration.relayHost, port: acceleration.relayPort }) : undefined;
  logger.info(
    {
      entryId,
      nickname,
      clientIp,
      channel: facts.channel,
      target,
      ...(acceleration ? { relayName: acceleration.name, relayTarget } : {}),
    },
    "WebClient connecting",
  );
  recorder?.started({
    id: entryId,
    nickname,
    clientIp,
    target,
    ...(userAgent ? { userAgent } : {}),
    ...(acceleration && relayTarget ? { relay: { name: acceleration.name, target: relayTarget } } : {}),
  });
}
