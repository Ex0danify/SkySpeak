import type { Identity } from "../../lib/teamspeak/index.js";
import { teamSpeakTargetKey, type TeamSpeakTarget } from "../../shared/teamSpeakTarget.js";

/** The lease of one identity on one server, the same key for the pre-connect hint and the connect-time lock. */
export function leaseKey(target: TeamSpeakTarget, identity: Identity): string {
  return `${teamSpeakTargetKey(target)}:${identity.toString()}`;
}

/** Stops one persisted TS identity from being used by two live browser sessions on the same target. */
export class IdentityLeaseStore {
  private readonly owners = new Map<string, string>();

  acquire(key: string, owner: string): boolean {
    const currentOwner = this.owners.get(key);
    if (currentOwner && currentOwner !== owner) return false;
    this.owners.set(key, owner);
    return true;
  }

  release(key: string, owner: string): void {
    if (this.owners.get(key) === owner) this.owners.delete(key);
  }

  isLeased(key: string): boolean {
    return this.owners.has(key);
  }
}
