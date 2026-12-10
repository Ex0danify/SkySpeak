import { ref } from "vue";
import {
  listIdentities,
  loadLocalPreferences,
  removeIdentity,
  renameIdentity as renameStoredIdentity,
  saveIdentity,
  saveLocalPreferences,
  type StoredIdentity,
} from "@/shared/services/localPersistence.js";
import { IdentityMintError, mintIdentity, validateIdentity } from "@/features/identity/identityMintClient.js";
import { raiseIdentityLevel } from "@/features/identity/raiseIdentityLevel.js";
import { randomHex } from "@/shared/lib/randomId";

export type MintPhase = "idle" | "queued" | "minting" | "searching" | "done" | "error";

/** Progress of the in-flight mint, for the picker UI to bind to. */
export interface MintState {
  phase: MintPhase;
  /** Waiters ahead in the queue while `phase` is "queued". */
  ahead?: number;
  /** The gateway error code when `phase` is "error". */
  code?: string;
  /** Usual search time on this device while `phase` is "searching", once the first chunk measured its speed. */
  seconds?: number;
}

export interface CreateOptions {
  label?: string;
  level?: number;
  signal?: AbortSignal;
}

export type CreateResult = { ok: true; identity: StoredIdentity } | { ok: false; code: string };
export type ImportResult = { ok: true; identity: StoredIdentity } | { ok: false; code: string };

export interface ExportedIdentity {
  label?: string;
  privateMaterial: string;
}

function newId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${randomHex(8)}`;
}

/** Manages the device's saved identities over the persistence layer and the gateway mint/validate
 *  endpoints: list, select, create (minted), rename, remove, import, export. */
export function useIdentityManager() {
  const identities = ref<StoredIdentity[]>([]);
  const selectedId = ref<string | undefined>(undefined);
  const defaultId = ref<string | undefined>(undefined);
  const mintState = ref<MintState>({ phase: "idle" });

  const has = (id: string | undefined): boolean => Boolean(id) && identities.value.some((entry) => entry.id === id);

  async function refresh(): Promise<void> {
    identities.value = await listIdentities();
  }

  async function init(): Promise<void> {
    await refresh();
    const preferences = await loadLocalPreferences();
    // A populated store without a stored default adopts its first entry, so one identity is always marked.
    const resolvedDefault = has(preferences.defaultIdentityId) ? preferences.defaultIdentityId : identities.value[0]?.id;
    if (resolvedDefault !== preferences.defaultIdentityId) await setDefault(resolvedDefault);
    else defaultId.value = resolvedDefault;
    // Arrival always starts from the default: the dropdown is a per-connection override, not a remembered
    // choice. Persisting it keeps the recents log tagging the identity that is actually shown.
    await select(defaultId.value);
  }

  async function select(id: string | undefined): Promise<void> {
    selectedId.value = id;
    await saveLocalPreferences({ schemaVersion: 1, selectedIdentityId: id });
  }

  async function setDefault(id: string | undefined): Promise<void> {
    defaultId.value = id;
    await saveLocalPreferences({ schemaVersion: 1, defaultIdentityId: id });
  }

  // Reads the stored default, a manager that never ran init() has none in memory and would overwrite the real one.
  async function adoptAsDefaultIfNone(id: string): Promise<void> {
    const stored = (await loadLocalPreferences()).defaultIdentityId;
    if (has(stored)) defaultId.value = stored;
    else await setDefault(id);
  }

  function failed(error: unknown): { ok: false; code: string } {
    const code = error instanceof IdentityMintError ? error.code : "MINT_FAILED";
    mintState.value = { phase: "error", code };
    return { ok: false, code };
  }

  async function create({ label, level, signal }: CreateOptions = {}): Promise<CreateResult> {
    mintState.value = { phase: "queued" };
    try {
      const minted = await mintIdentity({
        level,
        signal,
        onPosition: (ahead) => (mintState.value = { phase: "queued", ahead }),
        onMinting: () => (mintState.value = { phase: "minting" }),
      });
      const now = Date.now();
      const identity: StoredIdentity = { id: newId(), label, privateMaterial: minted.identity, createdAt: now, lastUsedAt: now };
      await saveIdentity(identity);
      await refresh();
      await select(identity.id);
      await adoptAsDefaultIfNone(identity.id);
      mintState.value = { phase: "done" };
      return { ok: true, identity };
    } catch (error) {
      return failed(error);
    }
  }

  /**
   * Brings the selected identity up to `level` for a server that refused it, keeping its key and so its UID and the
   * groups the server gave it. Without a selected identity a new one is minted first. The search runs on this device, the
   * gateway only reports the level and public key.
   */
  async function raiseLevel(level: number, { label, signal }: Omit<CreateOptions, "level"> = {}): Promise<CreateResult> {
    let current = identities.value.find((entry) => entry.id === selectedId.value);
    if (!current) {
      const created = await create({ label, signal });
      if (!created.ok) return created;
      current = created.identity;
    }
    try {
      const info = await validateIdentity(current.privateMaterial, signal);
      if (info.level >= level) {
        mintState.value = { phase: "done" };
        return { ok: true, identity: current };
      }
      mintState.value = { phase: "searching" };
      const material = await raiseIdentityLevel(current.privateMaterial, info.publicKey, level, {
        signal,
        // About 2^level tries are needed on average, however many have already failed.
        onRate: (perSecond) => (mintState.value = { phase: "searching", seconds: 2 ** level / perSecond }),
      });
      const identity: StoredIdentity = { ...current, privateMaterial: material, lastUsedAt: Date.now() };
      if (!(await saveIdentity(identity))) return failed(new IdentityMintError("SAVE_FAILED"));
      await refresh();
      mintState.value = { phase: "done" };
      return { ok: true, identity };
    } catch (error) {
      return failed(error);
    }
  }

  async function rename(id: string, label: string): Promise<void> {
    await renameStoredIdentity(id, label);
    await refresh();
  }

  async function remove(id: string): Promise<void> {
    await removeIdentity(id);
    await refresh();
    if (defaultId.value === id) await setDefault(identities.value[0]?.id);
    if (selectedId.value === id) await select(defaultId.value);
  }

  function exportIdentity(id: string): ExportedIdentity | null {
    const identity = identities.value.find((entry) => entry.id === id);
    return identity ? { label: identity.label, privateMaterial: identity.privateMaterial } : null;
  }

  async function importIdentity(privateMaterial: string, label?: string): Promise<ImportResult> {
    try {
      await validateIdentity(privateMaterial);
    } catch (error) {
      return { ok: false, code: error instanceof IdentityMintError ? error.code : "INVALID_IDENTITY" };
    }
    const now = Date.now();
    const identity: StoredIdentity = { id: newId(), label, privateMaterial, createdAt: now, lastUsedAt: now };
    const saved = await saveIdentity(identity);
    if (!saved) return { ok: false, code: "SAVE_FAILED" };
    await refresh();
    await select(identity.id);
    await adoptAsDefaultIfNone(identity.id);
    return { ok: true, identity };
  }

  return {
    identities,
    selectedId,
    defaultId,
    mintState,
    init,
    refresh,
    select,
    setDefault,
    create,
    raiseLevel,
    rename,
    remove,
    exportIdentity,
    importIdentity,
  };
}
