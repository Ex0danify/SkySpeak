import { securityLevel } from "@/features/identity/offsetSearch.js";
import type { StoredIdentity } from "@/shared/services/localPersistence.js";

/** The security level of a saved identity, undefined until its public key is known. */
export function identityLevel({ privateMaterial, publicKey }: StoredIdentity): number | undefined {
  // The material is `base64(d):offset`.
  return publicKey ? securityLevel(publicKey, privateMaterial.slice(privateMaterial.lastIndexOf(":") + 1)) : undefined;
}
