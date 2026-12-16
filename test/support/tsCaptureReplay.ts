import { CommandTracker } from "../../src/lib/teamspeak/command/commandTracker.js";
import type { SessionEvent } from "../../src/lib/teamspeak/session/sessionEvents.js";
import { SessionState } from "../../src/lib/teamspeak/session/sessionState.js";
import { PacketType } from "../../src/lib/teamspeak/transport/packetTypes.js";
import { parseCommand } from "../../src/lib/teamspeak/wire/commandText.js";
import { loadServerCommands, type SessionFile } from "./tsCaptureFixtures.js";

/**
 * A recorded session on its way through the tracker into a `SessionState`, the real path. The recorder
 * sends one message to its channel when the welcome is over, the rest is what the witness did and then our own leave.
 */
export function startReplay(file: SessionFile) {
  const [initServer, ...rest] = loadServerCommands(file).filter((text) => !text.startsWith("initiv"));
  const start = parseCommand(initServer).rows[0];
  const session = new SessionState();
  session.start(start, Number(start.aclid));
  const events: SessionEvent[] = [];
  // The tracker drops answers to commands we did not send and hands on the rest.
  const tracker = new CommandTracker(
    { sendCommand: () => undefined },
    { notification: (command) => events.push(...session.apply(command)) },
  );
  const feed = (texts: readonly string[]) => {
    for (const text of texts) tracker.receive({ type: PacketType.command, flags: 0, payload: Buffer.from(text) });
  };
  const activityStart = rest.findIndex((text) => text.startsWith("notifytextmessage "));
  return {
    session,
    events,
    feed,
    selfId: Number(start.aclid),
    welcome: rest.slice(0, activityStart),
    activity: rest.slice(activityStart, -1),
    leave: rest[rest.length - 1],
  };
}
