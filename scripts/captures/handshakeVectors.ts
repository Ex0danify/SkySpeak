import { deriveLicenseKey, parseLicenseChain } from "../../src/lib/teamspeak/crypto/licenseChain.js";
import { type PacketDirection, Ts6PacketKeys, ts6Secrets } from "../../src/lib/teamspeak/crypto/packetKeys.js";
import { createX25519Key, x25519SharedSecret } from "../../src/lib/teamspeak/crypto/x25519.js";
import type { ExpandOptions } from "../../src/lib/teamspeak/handshake/handshakeFlavor.js";
import { acceptInitivxalpha } from "../../src/lib/teamspeak/handshake/ts6Handshake.js";
import { PacketType } from "../../src/lib/teamspeak/transport/packetTypes.js";
import type { CommandRow } from "../../src/lib/teamspeak/wire/commandRows.js";

function licenseValues(row: CommandRow, options: ExpandOptions) {
  const license = Buffer.from(row.l, "base64");
  const blocks = parseLicenseChain(license);
  return {
    licenseBlockTypes: blocks.map((block) => block.type),
    derivedKeyHex: (options.deriveServerKey?.(license) ?? deriveLicenseKey(blocks)).toString("hex"),
  };
}

export function legacyVectors(row: CommandRow, options: ExpandOptions) {
  return { initivexpand2: row, ...licenseValues(row, options) };
}

export function alphaVectors(row: CommandRow, options: ExpandOptions & { ephemeralSeed: Uint8Array }) {
  const epsilon = Buffer.from(row.epsilon, "base64");
  const beta = Buffer.from(row.beta, "base64");
  const ecdh = x25519SharedSecret(createX25519Key(options.ephemeralSeed).privateKey, epsilon);
  const { sharedIv, fakeMac } = ts6Secrets(ecdh, options.alpha, beta);
  return {
    initivxalpha: row,
    ...licenseValues(row, options),
    sharedIvVector: {
      ecdh: ecdh.toString("hex"),
      alpha: Buffer.from(options.alpha).toString("hex"),
      beta: beta.toString("hex"),
      sharedIV: sharedIv.toString("hex"),
      fakeMac: fakeMac.toString("hex"),
    },
  };
}

/** Key and nonce of the first packet of every encrypted packet type, in both directions. */
export function keySchedule(row: CommandRow, options: ExpandOptions) {
  const { sharedIv } = acceptInitivxalpha(row, options);
  const keys = new Ts6PacketKeys(sharedIv);
  const types = [PacketType.command, PacketType.commandLow, PacketType.ack, PacketType.ackLow];
  return (["c2s", "s2c"] satisfies PacketDirection[]).flatMap((direction) =>
    types.map((packetType) => {
      const { key, nonce } = keys.keyFor(direction, packetType, 0, 0);
      const output = Buffer.concat([key, nonce]).toString("hex");
      return { direction, packetType, generation: 0, sharedIV: sharedIv.toString("hex"), output };
    }),
  );
}
