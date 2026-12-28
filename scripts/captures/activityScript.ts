import { poll } from "../../e2e/support/poll.js";
import { TeamSpeakConnection } from "../../src/lib/teamspeak/client/teamSpeakConnection.js";
import { channelCreate, channelDelete, channelEdit, channelMove } from "../../src/lib/teamspeak/command/channelCommands.js";
import {
  clientKick,
  clientMove,
  clientPoke,
  clientUpdate,
  sendTextMessage,
  TextMessageTarget,
} from "../../src/lib/teamspeak/command/clientCommands.js";
import { generateIdentity } from "../../src/lib/teamspeak/crypto/identity.js";
import { WITNESS_VOICE_FRAMES } from "../../src/lib/teamspeak/testing/index.js";
import type { Administrator } from "./serverAdmin.js";
import { type PreparedServer, WITNESS_NICKNAME } from "./serverState.js";

const VISITOR = "Capture Visitor";
const GUEST = "Capture Guest";
const RENAMED = "Capture Witness renamed";
const SCRATCH = "Capture scratch";
const SCRATCH_EDITED = "Capture scratch edited";
/** The server needs a moment to tell the recorder, and the flood limits want the commands spread out. */
const PAUSE_MS = 600;
/** One opus frame of a client lasts 20 ms. */
const VOICE_FRAME_MS = 20;

type Client = Pick<TeamSpeakConnection, "clientId" | "session">;

export interface ActivityStage {
  witness: Client & Pick<TeamSpeakConnection, "command" | "sendVoice">;
  admin: Administrator;
  /** Connects one more client, which the script lets leave or kicks. */
  joinClient(nickname: string): Promise<Pick<TeamSpeakConnection, "clientId" | "disconnect">>;
  pauseMs?: number;
}

export function activityStage({ witness, admin }: PreparedServer, address: { host: string; port: number }): ActivityStage {
  const joinClient = async (nickname: string) => {
    const client = new TeamSpeakConnection({ address, identity: generateIdentity(8), nickname });
    await client.connect();
    return client;
  };
  return { witness, admin, joinClient };
}

/**
 * Lets the witness and a few more clients act while the recorder listens, so the recording holds what a
 * server sends about joins, moves, kicks and channel changes. Every step undoes itself, the second
 * handshake of a server starts from the same state. Returns the steps that failed, a refusal by the
 * server is no failure, it is traffic too.
 */
export async function playActivity(recorder: Client, stage: ActivityStage): Promise<string[]> {
  const { witness, admin } = stage;
  const failed: string[] = [];
  const pause = () => new Promise((resolve) => setTimeout(resolve, stage.pauseMs ?? PAUSE_MS));
  const step = async (what: string, run: () => Promise<unknown>) => {
    try {
      await run();
    } catch (error) {
      failed.push(`${what}: ${(error as Error).message}`);
    }
    await pause();
  };
  const channelId = (name: string) =>
    poll(
      () => witness.session.channels().find((channel) => channel.name === name)?.id,
      (id) => id !== undefined,
      { timeoutMs: 5_000, intervalMs: 100, message: `the channel "${name}"` },
    ) as Promise<bigint>;
  const toChannelAndBack = async (client: Client, run: (request: ReturnType<typeof clientMove>) => Promise<unknown>, target: string) => {
    const home = client.session.self.channelId;
    await run(clientMove({ clientId: client.clientId, channelId: await channelId(target) }));
    await pause();
    await run(clientMove({ clientId: client.clientId, channelId: home }));
  };

  await step("a client joins and leaves", async () => {
    const visitor = await stage.joinClient(VISITOR);
    await pause();
    await visitor.disconnect();
  });
  await step("the witness renames itself", () => witness.command(clientUpdate({ nickname: RENAMED })));
  await step("the witness writes to the recorder", () =>
    witness.command(sendTextMessage(TextMessageTarget.client, recorder.clientId, "capture private message")),
  );
  await step("the witness pokes the recorder", () => {
    const poke = clientPoke(recorder.clientId, "capture poke");
    // A guest may not poke, the server's own administration does it then.
    return witness.command(poke).catch(() => admin(poke));
  });
  await step("the witness talks", async () => {
    for (const frame of WITNESS_VOICE_FRAMES) {
      witness.sendVoice(frame);
      await new Promise((resolve) => setTimeout(resolve, stage.pauseMs === 0 ? 0 : VOICE_FRAME_MS));
    }
  });
  await step("the witness changes its channel and back", () =>
    toChannelAndBack(witness, (request) => witness.command(request), "Capture first"),
  );
  await step("the recorder is moved and back", () => toChannelAndBack(recorder, admin, "Capture second"));
  await step("a client is moved, kicked from its channel and from the server", async () => {
    const guest = await stage.joinClient(GUEST);
    try {
      await pause();
      await admin(clientMove({ clientId: guest.clientId, channelId: await channelId("Capture first") }));
      await pause();
      await admin(clientKick(guest.clientId, "channel", "capture channel kick"));
      await pause();
      await admin(clientKick(guest.clientId, "server", "capture server kick"));
    } finally {
      await guest.disconnect().catch(() => undefined);
    }
  });
  await step("a channel is created, edited, moved and deleted", async () => {
    await admin(channelCreate({ name: SCRATCH, type: "permanent" }));
    const id = await channelId(SCRATCH);
    await pause();
    await admin(channelEdit(id, { name: SCRATCH_EDITED, maxClients: 5 }));
    await pause();
    await admin(channelMove(id, await channelId("Capture first")));
    await pause();
    await admin(channelDelete(id, false));
  });
  await step("what is left is cleaned up", async () => {
    await witness.command(clientUpdate({ nickname: WITNESS_NICKNAME }));
    for (const channel of witness.session.channels().filter(({ name }) => name === SCRATCH || name === SCRATCH_EDITED)) {
      await admin(channelDelete(channel.id, true));
    }
  });
  return failed;
}
