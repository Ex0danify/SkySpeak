/**
 * Records sessions of the own TeamSpeak client against a disposable server in Docker, as fixtures for
 * the capture tests. A failed handshake means that server no longer accepts our client. Not part of CI.
 *
 *   SKYSPEAK_TEST_TS_LICENSE=accept npx tsx scripts/ts-lib-capture.ts ts6 [--out folder]
 *   SKYSPEAK_TEST_TS3_LICENSE=accept npx tsx scripts/ts-lib-capture.ts ts3 [--out folder]
 *
 * SKYSPEAK_TEST_TS_IMAGE or SKYSPEAK_TEST_TS3_IMAGE try another server release.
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
import { startCaptureServer } from "./captures/captureServers.js";
import { type Handshake, recordSession } from "./captures/recordSession.js";
import { type ServerKind, writeRecording } from "./captures/writeRecording.js";

// A TS6 server also gets the TS3 handshake, which is what the application speaks to it.
const HANDSHAKES: Record<ServerKind, Handshake[]> = { ts3: ["ts3"], ts6: ["ts6", "ts3"] };
/** Long enough for a few pings, pongs and their answers. */
const SETTLE_MS = 3_000;

async function exercise(connection: TeamSpeakConnection): Promise<void> {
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
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
}

const [kind, ...rest] = process.argv.slice(2);
if (kind !== "ts3" && kind !== "ts6") throw new Error("usage: ts-lib-capture.ts ts3|ts6 [--out folder]");
const out = rest[0] === "--out" && rest[1] ? rest[1] : "captures";

const server = await startCaptureServer(kind);
try {
  for (const handshake of HANDSHAKES[kind]) {
    const label = `${handshake.toUpperCase()} handshake against the ${kind.toUpperCase()} server`;
    try {
      const recording = await recordSession({
        handshake,
        address: { host: server.host, port: server.port },
        identity: generateIdentity(8),
        exercise,
      });
      const files = writeRecording(out, kind, recording);
      console.log(`OK      ${label}: ${recording.packets.length} packets, ${files.join(", ")} in ${out}/`);
    } catch (error) {
      console.error(`FAILED  ${label}: ${(error as Error).message}`);
      process.exitCode = 1;
    }
  }
} finally {
  await server.stop();
}
