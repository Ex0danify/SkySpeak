/**
 * Records sessions of the own TeamSpeak client against a disposable TS6 and TS3 server in Docker, as
 * fixtures for the capture tests, into `captures/`. A failed handshake means that server no longer
 * accepts our client. A second client, the witness, joins first and acts while each session is recorded.
 * It asks you to accept both server licenses first, so it only runs in a terminal.
 *
 *   npm run capture
 *
 * The TS6 server is the newest release. SKYSPEAK_TEST_TS_IMAGE or SKYSPEAK_TEST_TS3_IMAGE name another one.
 */
import { generateIdentity } from "../src/lib/teamspeak/crypto/identity.js";
import type { TeamSpeakConnection } from "../src/lib/teamspeak/client/teamSpeakConnection.js";
import {
  channelList,
  channelSubscribeAll,
  clientInfo,
  clientList,
  permissionList,
  sendTextMessage,
  TextMessageTarget,
  version,
} from "../src/lib/teamspeak/command/clientCommands.js";
import { parseCommand } from "../src/lib/teamspeak/wire/commandText.js";
import { fixtureFolder } from "../src/lib/teamspeak/testing/index.js";
import { type ActivityStage, activityStage, playActivity } from "./captures/activityScript.js";
import { acceptLicense, startCaptureServer } from "./captures/captureServers.js";
import { type Handshake, type Recording, recordSession } from "./captures/recordSession.js";
import { type PreparedServer, prepareServer } from "./captures/serverState.js";
import { type ServerKind, writeRecording } from "./captures/writeRecording.js";

// A TS6 server also gets the TS3 handshake, which is what the application speaks to it.
const HANDSHAKES: Record<ServerKind, Handshake[]> = { ts3: ["ts3"], ts6: ["ts6", "ts3"] };
/** Long enough for a few pings, pongs and their answers. */
const SETTLE_MS = 3_000;

async function exercise(connection: TeamSpeakConnection, stage: ActivityStage | undefined): Promise<void> {
  const commands = [
    channelSubscribeAll(),
    clientList(),
    channelList(),
    clientInfo(connection.clientId),
    version(),
    // Large enough that the server compresses and splits its answer.
    permissionList(),
    sendTextMessage(TextMessageTarget.channel, 0, "capture"),
  ];
  // A refusal is traffic worth recording too.
  await Promise.allSettled(commands.map((command) => connection.command(command, { timeoutMs: 5_000 })));
  // Without the witness the recording still holds the handshake and the commands above.
  for (const failure of stage ? await playActivity(connection, stage) : []) console.warn(`WARNING activity step failed, ${failure}`);
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
}

function serverVersion(recording: Recording): string {
  const initServer = recording.messages.find((message) => message.name === "initserver");
  return (initServer && parseCommand(initServer.text).rows[0].virtualserver_version) ?? "of unknown version";
}

function fail(what: string, error: unknown): void {
  console.error(`FAILED  ${what}: ${(error as Error).message}`);
  process.exitCode = 1;
}

async function recordHandshake(
  kind: ServerKind,
  handshake: Handshake,
  address: { host: string; port: number },
  stage: ActivityStage | undefined,
): Promise<void> {
  const label = `${handshake.toUpperCase()} handshake against the ${kind.toUpperCase()} server`;
  try {
    const recording = await recordSession({
      handshake,
      address,
      identity: generateIdentity(8),
      exercise: (connection) => exercise(connection, stage),
    });
    const files = writeRecording(fixtureFolder, kind, recording);
    console.log(`OK      ${label} ${serverVersion(recording)}: ${recording.packets.length} packets, ${files.join(", ")} in captures/`);
  } catch (error) {
    // Nothing was written, so the files of an earlier run are still there.
    fail(`${label}, earlier recording kept`, error);
  }
}

async function recordServer(kind: ServerKind): Promise<void> {
  const server = await startCaptureServer(kind);
  const address = { host: server.host, port: server.port };
  let prepared: PreparedServer | undefined;
  try {
    // The handshakes are still worth trying when this fails, only the tests that expect the witness miss it.
    prepared = await prepareServer(server).catch((error: unknown) => {
      fail(`setting up the ${kind.toUpperCase()} server`, error);
      return undefined;
    });
    const stage = prepared && activityStage(prepared, address);
    for (const handshake of HANDSHAKES[kind]) await recordHandshake(kind, handshake, address, stage);
  } finally {
    await prepared?.witness.disconnect();
    await server.stop();
  }
}

// TS6 goes first, a new release of it is what can lock the client out.
const SERVERS: ServerKind[] = ["ts6", "ts3"];

for (const kind of SERVERS) await acceptLicense(kind);
for (const kind of SERVERS) await recordServer(kind).catch((error: unknown) => fail(`${kind.toUpperCase()} server`, error));
