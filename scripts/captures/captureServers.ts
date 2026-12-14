import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { poll } from "../../e2e/helpers/poll.js";
import { LICENSE_VARIABLE, startServer, stopServer } from "../../e2e/real/server.js";
import { probeTeamSpeak } from "../../src/modules/teamspeak/index.js";
import type { ServerKind } from "./writeRecording.js";

const LICENSES: Record<ServerKind, { variable: string; read: string }> = {
  ts3: { variable: "SKYSPEAK_TEST_TS3_LICENSE", read: "docker run --rm -e TS3SERVER_LICENSE=view teamspeak" },
  ts6: {
    variable: LICENSE_VARIABLE,
    read: "docker run --rm --entrypoint cat teamspeaksystems/teamspeak6-server /opt/tsserver/LICENSE",
  },
};
const TS3_PORT = 19287;
const ts3ComposeFile = fileURLToPath(new URL("./compose.ts3.yml", import.meta.url));
// Away from the slot of `npm run test:real`, whose server a start would otherwise remove.
const TS6_SLOT = 50;

export interface CaptureServer {
  host: string;
  port: number;
  stop(): Promise<void>;
}

function requireAccepted(kind: ServerKind): void {
  const { variable, read } = LICENSES[kind];
  if (process.env[variable] === "accept") return;
  throw new Error(
    [
      `Recording a ${kind.toUpperCase()} server starts one in Docker. That server has its own license,`,
      "and it must be accepted by the person running the recorder:",
      `read it with  ${read}`,
      `and, if you agree, run the recorder with ${variable}=accept in your own environment.`,
      "",
      "Nothing in this repository sets it for you, and nothing was started.",
    ].join("\n"),
  );
}

function ts3Compose(...args: string[]): void {
  const result = spawnSync("docker", ["compose", "-f", ts3ComposeFile, ...args], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`docker compose ${args.join(" ")} failed:\n${result.stderr}${result.stdout}`);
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
  return { host: server.host, port: server.voicePort, stop: () => stopServer(server) };
}

async function startTs3(): Promise<CaptureServer> {
  const stop = async () => ts3Compose("down", "--volumes", "--remove-orphans");
  await stop();
  ts3Compose("up", "--detach");
  return { host: "127.0.0.1", port: TS3_PORT, stop };
}

/** A disposable server in Docker, ready for a client. */
export async function startCaptureServer(kind: ServerKind): Promise<CaptureServer> {
  requireAccepted(kind);
  const server = await (kind === "ts6" ? startTs6() : startTs3());
  try {
    await waitForVoice(server.host, server.port);
  } catch (error) {
    await server.stop();
    throw error;
  }
  return server;
}
