import { poll } from "../../e2e/support/poll.js";
import { TeamSpeakConnection } from "../../src/lib/teamspeak/client/teamSpeakConnection.js";
import { generateIdentity } from "../../src/lib/teamspeak/crypto/identity.js";
import type { CaptureServer, CreateChannel } from "./captureServers.js";

/** The capture tests expect this nickname and the channel names below. */
const WITNESS_NICKNAME = "Capture Witness";

async function createChannels(witness: TeamSpeakConnection, create: CreateChannel): Promise<void> {
  const defaultId = witness.session.self.channelId;
  await create("Capture first", {});
  const firstId = await poll(
    async () => witness.session.channels().find((channel) => channel.name === "Capture first")?.id,
    (id) => id !== undefined,
    { timeoutMs: 5_000, intervalMs: 100, message: "the server to announce the new channel" },
  );
  // Placed right below the default channel, so the tree order differs from the order of creation.
  await create("Capture second", { channel_order: String(defaultId) });
  await create("Capture child", { cpid: String(firstId) });
}

/**
 * Gives the server something to tell a joining client: a few channels, and a second client in the
 * default channel. The returned witness stays connected until the recordings are done.
 */
export async function prepareServer(server: CaptureServer): Promise<TeamSpeakConnection> {
  const witness = new TeamSpeakConnection({
    address: { host: server.host, port: server.port },
    identity: generateIdentity(8),
    nickname: WITNESS_NICKNAME,
  });
  await witness.connect();
  try {
    await createChannels(witness, await server.channelCreator(witness));
  } catch (error) {
    await witness.disconnect();
    throw error;
  }
  return witness;
}
