import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { recordSession, type Handshake } from "../scripts/captures/recordSession.js";
import { writeRecording } from "../scripts/captures/writeRecording.js";
import { version } from "../src/lib/teamspeak/command/clientCommands.js";
import { generateIdentity } from "../src/lib/teamspeak/crypto/identity.js";
import { createLink, ManualClock } from "./support/tsLinkSimulator.js";
import { createLoopbackServer } from "./support/tsLoopbackServer.js";
import { cmd } from "./support/tsSessionScript.js";

const identity = generateIdentity(0);
let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "captures-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

/** Records against the loopback server, whose clock runs on its own so the connection can just be awaited. */
async function record(handshake: Handshake) {
  const clock = new ManualClock();
  const link = createLink(clock);
  const server = createLoopbackServer(link.b, {
    transport: { clock },
    ts6: handshake === "ts6",
    welcomePadding: 2_000,
    answer: (command) => [cmd("error", { id: 0, msg: "ok", return_code: command.rows[0].return_code ?? "" })],
  });
  const pump = setInterval(() => clock.advance(5), 1);
  try {
    const recording = await recordSession({
      handshake,
      address: { host: "127.0.0.1", port: 9987 },
      identity,
      transport: { clock },
      testSeams: { deriveServerKey: server.deriveServerKey },
      socketFactory: async () => link.a,
      exercise: async (connection) => void (await connection.command(version())),
    });
    return { recording, server };
  } finally {
    clearInterval(pump);
  }
}

it("keeps the earlier recording when writing the new one breaks off", async () => {
  const file = join(folder, "ts3LegacyPackets.json");
  writeFileSync(file, "earlier");
  // A directory in the way of the partial file, as a stand-in for a full disk.
  mkdirSync(`${file}.partial`);
  const { recording } = await record("ts3");

  expect(() => writeRecording(folder, "ts3", recording)).toThrow();

  expect(readFileSync(file, "utf8")).toBe("earlier");
});

const read = (name: string) => JSON.parse(readFileSync(join(folder, name), "utf8"));

describe("capture recorder", () => {
  it.each(["ts3", "ts6"] as const)("opens every packet of a %s handshake, both directions", async (handshake) => {
    const { recording } = await record(handshake);

    const names = recording.messages.map((message) => `${message.direction} ${message.name}`);
    const [answer, reply] = handshake === "ts6" ? ["initivxalpha", "clientivxalpha"] : ["initivexpand2", "clientek"];
    expect(names).toEqual(
      expect.arrayContaining([`s2c ${answer}`, `c2s ${reply}`, "c2s clientinit", "s2c initserver", "s2c channellist", "c2s version"]),
    );
    // The padded channel list takes several packets.
    expect(recording.messages.find((message) => message.name === "channellist")!.packetIds.length).toBeGreaterThan(1);
    const sessionKeys = recording.packets.filter((packet) => packet.keyKind?.startsWith("session"));
    expect(new Set(sessionKeys.map((packet) => packet.direction))).toEqual(new Set(["c2s", "s2c"]));
  });

  it("derives the TS6 secrets the server derived on its side", async () => {
    const { recording, server } = await record("ts6");

    const sharedIv = server.ivStruct!.toString("hex");
    expect(recording.vectors.alpha!.sharedIvVector.sharedIV).toBe(sharedIv);
    expect(recording.schedule![0].sharedIV).toBe(sharedIv);
  });

  it("writes the fixture files and keeps the vectors of both handshakes", async () => {
    const legacy = await record("ts3");
    writeRecording(folder, "ts3", legacy.recording);
    const alpha = await record("ts6");
    const files = writeRecording(folder, "ts6", alpha.recording);

    expect(files).toEqual(["ts6AlphaPackets.json", "ts6ServerSession.json", "ts6AlphaKeySchedule.json", "handshakeVectors.json"]);
    expect(Object.keys(read("handshakeVectors.json"))).toEqual(["legacy", "alpha"]);
    expect(read("ts3LegacyPackets.json").packets).toHaveLength(legacy.recording.packets.length);
    expect(read("ts3ServerSession.json").commands.length).toBeGreaterThan(0);
  });

  it("does not replace the native session when the TS3 handshake runs against a TS6 server", async () => {
    const { recording } = await record("ts3");

    expect(writeRecording(folder, "ts6", recording)).toEqual(["ts6LegacyPackets.json", "handshakeVectors.json"]);
  });
});
