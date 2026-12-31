/**
 * How many voice sessions one event loop carries.
 *
 * Runs the gateway with a fake TeamSpeak server in this process and the browsers in processes of their own.
 * All sessions sit in one channel and a few of them talk without a pause. Sessions are added in steps until
 * the 99th percentile of the event loop delay, less the idle delay, passes the limit, or the gateway's
 * session cap is reached.
 *
 *   npx tsx scripts/bench-voice-sessions.ts [--transport webrtc|ws] [--talkers 2] [--step 5] [--max 100]
 *     [--seconds 10] [--limit 10]
 *
 * Not run by `npm test`, not part of CI. WebRTC needs free UDP ports 40000-49999 on loopback.
 *
 * The fake server skips the TeamSpeak packet encryption and UDP. The cost of the encryption is measured
 * on its own and printed, it is not part of the delay.
 */
import { fork, type ChildProcess } from "node:child_process";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { createTransportPair } from "../src/lib/teamspeak/testing/tsTransportPair.js";
import { PacketType } from "../src/lib/teamspeak/transport/packetTypes.js";
import type { AdminAudioFlow, AdminLiveSessions } from "../src/protocol/http/index.js";
import { MAX_ACTIVE_SESSIONS } from "../src/shared/constants.js";
import { enableWebRtc } from "../test/support/voice.js";
import { startGateway, voiceQuery, type Gateway } from "../test/support/gateway.js";
import type { ClientsReply, ClientsRequest, Transport } from "./bench-voice-sessions-clients.js";

const FRAMES_PER_SECOND = 50;
const SESSIONS_PER_CLIENT_PROCESS = 20;
const SETTLE_MS = 2_000;
/** A step that delivers less than this share of the audio has failed, whatever its delay. */
const MIN_DELIVERED = 0.95;

function option(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1]! : fallback;
}

function count(name: string, fallback: number): number {
  const value = Number(option(name, String(fallback)));
  if (!Number.isInteger(value) || value < 1) throw new Error(`--${name} needs a positive integer`);
  return value;
}

const transport = option("transport", "webrtc") as Transport;
if (transport !== "webrtc" && transport !== "ws") throw new Error("--transport is webrtc or ws");
const talkers = count("talkers", 2);
const step = count("step", 5);
const max = Math.min(count("max", MAX_ACTIVE_SESSIONS), MAX_ACTIVE_SESSIONS);
const seconds = count("seconds", 10);
const limitMs = count("limit", 10);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function ask(child: ChildProcess, request: ClientsRequest): Promise<ClientsReply> {
  return new Promise((resolve, reject) => {
    const onExit = (code: number | null) => reject(new Error(`client process ended with ${code}`));
    child.once("exit", onExit);
    child.once("message", (reply: ClientsReply) => {
      child.off("exit", onExit);
      if (reply.type === "failed") reject(new Error(reply.error));
      else resolve(reply);
    });
    child.send(request);
  });
}

async function received(children: ChildProcess[]): Promise<number> {
  const replies = await Promise.all(children.map((child) => ask(child, { type: "count" })));
  return replies.reduce((sum, reply) => sum + (reply.type === "count" ? reply.received : 0), 0);
}

/** A loop delay histogram reads about its own resolution when nothing happens, so the idle value is taken off. */
async function loopDelayP99(ms: number): Promise<number> {
  const histogram = monitorEventLoopDelay({ resolution: 1 });
  histogram.enable();
  await sleep(ms);
  histogram.disable();
  return histogram.percentile(99) / 1e6;
}

const MIXER_COUNTERS = ["webrtcPacerLateTicks", "webrtcQueueUnderrunTicks", "webrtcQueueDroppedFrames", "egressDroppedFrames"] as const;
type Counters = Record<(typeof MIXER_COUNTERS)[number], number>;

async function counters(gateway: Gateway): Promise<Counters> {
  const admin = await gateway.adminSession();
  const { sessions } = (await (await admin.get("sessions")).json()) as AdminLiveSessions;
  const sum = (key: keyof Counters) => sessions.reduce((total, session) => total + (session.audio as AdminAudioFlow)[key], 0);
  return Object.fromEntries(MIXER_COUNTERS.map((key) => [key, sum(key)])) as Counters;
}

interface Step {
  delayMs: number;
  delivered: number;
}

async function measure(gateway: Gateway, children: ChildProcess[], sessions: number, idleMs: number): Promise<Step> {
  await sleep(SETTLE_MS);
  const before = await counters(gateway);
  await received(children);
  const start = performance.now();
  const cpuStart = process.cpuUsage();
  const delayMs = Math.max(0, (await loopDelayP99(seconds * 1000)) - idleMs);
  const cpu = process.cpuUsage(cpuStart);
  const elapsed = performance.now() - start;
  const arrived = await received(children);
  const after = await counters(gateway);

  // Over WebRTC every session gets one mixed packet per tick. Over the WebSocket it gets one frame per talker it hears.
  const talking = Math.min(talkers, sessions);
  const streams = transport === "webrtc" ? sessions : sessions * talking - talking;
  const delivered = streams ? arrived / ((streams * FRAMES_PER_SECOND * elapsed) / 1000) : 1;
  const memory = process.memoryUsage();
  const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(0);
  const changes = MIXER_COUNTERS.map((key) => `${key.replace("webrtc", "")} ${after[key] - before[key]}`).join("  ");
  console.log(
    `${String(sessions).padStart(4)} sessions  delay p99 ${delayMs.toFixed(1).padStart(6)} ms  ` +
      `cpu ${(((cpu.user + cpu.system) / 1000 / elapsed) * 100).toFixed(0).padStart(3)} %  ` +
      `heap ${mb(memory.heapUsed)} MB  buffers ${mb(memory.arrayBuffers)} MB  rss ${mb(memory.rss)} MB  ` +
      `delivered ${(delivered * 100).toFixed(1)} %  ${changes}`,
  );
  return { delayMs, delivered };
}

/** Time to encrypt one voice packet and to decrypt it again, the work the fake server leaves out. */
function packetCryptoMicros(): number {
  const { client, server, clock } = createTransportPair();
  const body = Buffer.alloc(120, 0x55);
  const packets = 20_000;
  const start = performance.now();
  for (let i = 0; i < packets; i++) {
    client.handler.sendVoice(PacketType.voice, body);
    clock.advance(1);
  }
  const micros = ((performance.now() - start) * 1000) / packets;
  clock.advance(1000);
  if (server.voice.length !== packets) throw new Error(`only ${server.voice.length} of ${packets} packets arrived`);
  return micros;
}

async function addSession(gateway: Gateway, children: ChildProcess[], index: number): Promise<void> {
  if (index % SESSIONS_PER_CLIENT_PROCESS === 0) children.push(fork(new URL("./bench-voice-sessions-clients.ts", import.meta.url)));
  const ticket = gateway.ticket({ nickname: `bench${index}` });
  const url = `${gateway.wsUrl}${voiceQuery(ticket)}`;
  await ask(children.at(-1)!, { type: "join", transport, url, talks: index < talkers });
}

async function run(): Promise<void> {
  const gateway = await startGateway();
  const children: ChildProcess[] = [];
  // The fake clients keep every packet they send, which would read as heap growth.
  const forget = setInterval(() => {
    for (const client of gateway.ts.created) client.sentVoice.length = 0;
  }, 1000);
  try {
    if (transport === "webrtc") enableWebRtc(gateway, [40000, 49999]);
    await gateway.adminSession();
    // Let the start up work pass, or the idle delay reads high.
    await sleep(SETTLE_MS);
    const idleMs = await loopDelayP99(3000);
    console.log(`${transport}, ${talkers} talker(s), idle delay p99 ${idleMs.toFixed(1)} ms, limit ${limitMs} ms above it`);
    let sessions = 0;
    let carried = 0;
    while (sessions < max) {
      for (const target = Math.min(sessions + step, max); sessions < target; sessions++) await addSession(gateway, children, sessions);
      const { delayMs, delivered } = await measure(gateway, children, sessions, idleMs);
      if (delayMs > limitMs || delivered < MIN_DELIVERED) break;
      carried = sessions;
    }
    const micros = packetCryptoMicros();
    const talking = Math.min(talkers, carried);
    // Every heard stream is decrypted once per listener, every talker's own packets are encrypted once.
    const operationsPerSecond = (carried * talking - talking + talking) * FRAMES_PER_SECOND;
    console.log(`carried within the limit: ${carried} sessions`);
    console.log(
      `packet encryption and decryption ${micros.toFixed(1)} us together, ` +
        `about ${((operationsPerSecond * micros) / 2 / 10_000).toFixed(1)} % of one core more at ${carried} sessions`,
    );
  } finally {
    clearInterval(forget);
    for (const child of children) child.kill();
    await gateway.close();
  }
}

await run();
process.exit(0);
