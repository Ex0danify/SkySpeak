import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { poll } from "../../e2e/support/poll.js";
import { LICENSE_VARIABLE, startServer, stopServer, WebQuery } from "../../e2e/real/server.js";
import type { TeamSpeakConnection } from "../../src/lib/teamspeak/client/teamSpeakConnection.js";
import { probeTeamSpeak } from "../../src/modules/teamspeak/index.js";
import { fixtureFolder } from "../../test/support/tsCaptureFixtures.js";
import { requireConsent, terminal } from "./licenseConsent.js";
import type { ServerKind } from "./writeRecording.js";

interface ServerImage {
  imageVariable: string;
  image: string;
  licenseVariable: string;
  licensePath: string;
}

const SERVERS: Record<ServerKind, ServerImage> = {
  // 3.13.9, pinned by digest so a run cannot change license or protocol behavior silently.
  ts3: {
    imageVariable: "SKYSPEAK_TEST_TS3_IMAGE",
    image: "teamspeak@sha256:88335936d0969ffb7182c292f72319167db3722770a8db0c175b4e6fb8bc03ad",
    licenseVariable: "SKYSPEAK_TEST_TS3_LICENSE",
    licensePath: "/opt/ts3server/LICENSE",
  },
  // The newest release is what operators run, and an old beta stops starting after about two months.
  ts6: {
    imageVariable: "SKYSPEAK_TEST_TS_IMAGE",
    image: "teamspeaksystems/teamspeak6-server:latest",
    licenseVariable: LICENSE_VARIABLE,
    licensePath: "/opt/tsserver/LICENSE",
  },
};
const TS3_PORT = 19287;
const ts3ComposeFile = fileURLToPath(new URL("./compose.ts3.yml", import.meta.url));
// Away from the slot of `npm run test:real`, whose server a start would otherwise remove.
const TS6_SLOT = 50;

export type CreateChannel = (name: string, fields: Record<string, string>) => Promise<unknown>;

export interface CaptureServer {
  host: string;
  port: number;
  /** How to create permanent channels on this server, which takes more rights than a guest has. */
  channelCreator(witness: TeamSpeakConnection): Promise<CreateChannel>;
  stop(): Promise<void>;
}

function docker(...args: string[]): string {
  const result = spawnSync("docker", args, { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`docker ${args.join(" ")} failed:\n${result.stderr}${result.stdout}`);
  return result.stdout + result.stderr;
}

const ts3Compose = (...args: string[]) => docker("compose", "-f", ts3ComposeFile, ...args);

/** Downloads the image that is about to run and reads the license inside it, without starting the server. */
function licenseText({ imageVariable, image, licensePath }: ServerImage): string {
  const chosen = (process.env[imageVariable] ??= image);
  console.log(`Fetching ${chosen}`);
  docker("pull", "--quiet", chosen);
  return docker("run", "--rm", "--network", "none", "--entrypoint", "cat", chosen, licensePath);
}

/** Resolves once the voice port answers the first handshake packet, which logs no client in. */
async function waitForVoice(host: string, port: number): Promise<void> {
  await poll(
    () =>
      probeTeamSpeak({ host, port }).then(
        () => true,
        () => false,
      ),
    Boolean,
    { timeoutMs: 90_000, intervalMs: 500, message: "the TeamSpeak server's voice port to answer" },
  );
}

async function startTs6(): Promise<CaptureServer> {
  const server = await startServer(Number(process.env.SKYSPEAK_TEST_TS_SLOT ?? TS6_SLOT));
  const channelCreator = async (): Promise<CreateChannel> => {
    const query = WebQuery.for(server);
    // Several joins and commands in a row would otherwise reach the flood limits.
    await query.call("serveredit", {
      virtualserver_antiflood_points_tick_reduce: 1000,
      virtualserver_antiflood_points_needed_command_block: 1_000_000,
      virtualserver_antiflood_points_needed_ip_block: 1_000_000,
    });
    return (name, fields) => query.createChannel(name, fields);
  };
  return { host: server.host, port: server.voicePort, channelCreator, stop: () => stopServer(server) };
}

/** A TS3 server prints a server admin key on its first start, which the witness redeems. */
async function ts3ChannelCreator(witness: TeamSpeakConnection): Promise<CreateChannel> {
  const token = await poll(
    async () => /token=(\S+)/.exec(ts3Compose("logs", "tsserver"))?.[1],
    (found) => found !== undefined,
    { timeoutMs: 30_000, intervalMs: 500, message: "the TS3 server to print its privilege key" },
  );
  await witness.command({ name: "tokenuse", params: { token: token! } });
  return (name, fields) => witness.command({ name: "channelcreate", params: { channel_name: name, channel_flag_permanent: 1, ...fields } });
}

async function startTs3(): Promise<CaptureServer> {
  const stop = async () => {
    ts3Compose("down", "--volumes", "--remove-orphans");
  };
  await stop();
  ts3Compose("up", "--detach");
  return { host: "127.0.0.1", port: TS3_PORT, channelCreator: ts3ChannelCreator, stop };
}

/** Asks the person to accept the license of one server, which has to happen before it starts. */
export async function acceptLicense(kind: ServerKind): Promise<void> {
  const image = SERVERS[kind];
  await requireConsent({
    server: kind.toUpperCase(),
    license: () => licenseText(image),
    folder: join(fixtureFolder, "licenses"),
    prompt: terminal,
  });
  // What the compose files and the server start ask for, set only now that a person has accepted.
  process.env[image.licenseVariable] = "accept";
}

/** A disposable server in Docker, ready for a client. */
export async function startCaptureServer(kind: ServerKind): Promise<CaptureServer> {
  const server = await (kind === "ts6" ? startTs6() : startTs3());
  try {
    await waitForVoice(server.host, server.port);
  } catch (error) {
    await server.stop();
    throw error;
  }
  return server;
}
