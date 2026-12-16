import { poll } from "../../e2e/support/poll.js";
import { TeamSpeakConnection } from "../../src/lib/teamspeak/client/teamSpeakConnection.js";
import { generateIdentity } from "../../src/lib/teamspeak/crypto/identity.js";
import type { CaptureServer } from "./captureServers.js";
import type { Administrator } from "./serverAdmin.js";

/** The capture tests expect this nickname and the channel names below. */
export const WITNESS_NICKNAME = "Capture Witness";

export interface PreparedServer {
  /** Stays connected until the recordings are done. */
  witness: TeamSpeakConnection;
  admin: Administrator;
}

async function createChannels(witness: TeamSpeakConnection, admin: Administrator): Promise<void> {
  const create = (name: string, fields: Record<string, string>) =>
    admin({ name: "channelcreate", params: { channel_name: name, channel_flag_permanent: 1, ...fields } });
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
 * default channel, the witness, which also acts while the recordings run.
 */
export async function prepareServer(server: CaptureServer): Promise<PreparedServer> {
  const witness = new TeamSpeakConnection({
    address: { host: server.host, port: server.port },
    identity: generateIdentity(8),
    nickname: WITNESS_NICKNAME,
  });
  await witness.connect();
  try {
    const admin = await server.administrator(witness);
    await createChannels(witness, admin);
    return { witness, admin };
  } catch (error) {
    await witness.disconnect();
    throw error;
  }
}
