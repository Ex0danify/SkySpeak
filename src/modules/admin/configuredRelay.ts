import type { Logger } from "../../infra/logging/logger.js";
import type { PersistedRelayNode } from "../../infra/persistence/databaseTypes.js";
import { decryptSecret } from "../../infra/security/secretCrypto.js";
import type { ConfiguredAccelerationRelay } from "../relay/index.js";

/** The relay a stored node stands for, with its token decrypted. Undefined for a node that is off or has no usable token. */
export function configuredRelay(node: PersistedRelayNode, masterSecret: Buffer, logger: Logger): ConfiguredAccelerationRelay | undefined {
  if (!node.enabled || !node.host || !node.tokenEncrypted) return undefined;
  try {
    const token = decryptSecret(node.tokenEncrypted, masterSecret);
    return { id: node.id, name: node.name, relayHost: node.host, relayPort: node.port, token };
  } catch (error: unknown) {
    logger.error({ err: error, relayId: node.id }, "Stored acceleration relay token could not be decrypted");
    return undefined;
  }
}
