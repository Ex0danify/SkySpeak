import { nextTick, reactive } from "vue";
import { describe, expect, it, vi } from "vitest";
import type { VoiceState } from "@/features/session";
import { useJoinScreen } from "@/features/join/useJoinScreen";

const persistence = vi.hoisted(() => ({ available: true }));
vi.mock("@/shared/services/localPersistence.js", () => ({ isLocalPersistenceAvailable: () => persistence.available }));

function setup() {
  const voiceState = reactive({ errorCode: "", requiredIdentityLevel: 0 }) as unknown as VoiceState;
  const serverPasswordDialog = reactive({ open: false, password: "", errorCode: "" });
  const identityLevelDialog = reactive({ open: false, level: 0 });
  const clearError = vi.fn();
  useJoinScreen({ voiceState, serverPasswordDialog, identityLevelDialog, clearError });
  const fail = async (code: string, level = 0) => {
    voiceState.requiredIdentityLevel = level;
    voiceState.errorCode = code;
    await nextTick();
  };
  return { serverPasswordDialog, identityLevelDialog, clearError, fail };
}

describe("useJoinScreen", () => {
  it("opens the identity-level dialog with the level the server named, keeping the error", async () => {
    persistence.available = true;
    const { identityLevelDialog, clearError, fail } = setup();
    await fail("IDENTITY_SECURITY_LEVEL_TOO_LOW", 24);
    expect(identityLevelDialog).toEqual({ open: true, level: 24 });
    expect(clearError).not.toHaveBeenCalled();
  });

  it("leaves only the error when the server named no level or nothing can be saved", async () => {
    persistence.available = true;
    const unnamed = setup();
    await unnamed.fail("IDENTITY_SECURITY_LEVEL_TOO_LOW");
    expect(unnamed.identityLevelDialog.open).toBe(false);

    persistence.available = false;
    const unsaved = setup();
    await unsaved.fail("IDENTITY_SECURITY_LEVEL_TOO_LOW", 24);
    expect(unsaved.identityLevelDialog.open).toBe(false);
  });

  it("still opens the server-password dialog and clears that error", async () => {
    const { serverPasswordDialog, identityLevelDialog, clearError, fail } = setup();
    await fail("SERVER_PASSWORD_REQUIRED");
    expect(serverPasswordDialog).toMatchObject({ open: true, errorCode: "SERVER_PASSWORD_REQUIRED" });
    expect(identityLevelDialog.open).toBe(false);
    expect(clearError).toHaveBeenCalledOnce();
  });
});
