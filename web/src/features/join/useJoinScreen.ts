import { watch } from "vue";
import type { VoiceState } from "@/features/session";
import { isLocalPersistenceAvailable } from "@/shared/services/localPersistence.js";

export interface UseJoinScreenOptions {
  voiceState: VoiceState;
  serverPasswordDialog: { open: boolean; password: string; errorCode: string };
  identityLevelDialog: { open: boolean; level: number };
  clearError: () => void;
}

/** Dialogs and connect-time hooks of the join screen: the server-password dialog opens when the
 *  gateway reports `SERVER_PASSWORD_REQUIRED` / `INVALID_SERVER_PASSWORD`, the identity-level dialog
 *  when the server refused the identity and named the level it wants. */
export function useJoinScreen({ voiceState, serverPasswordDialog, identityLevelDialog, clearError }: UseJoinScreenOptions) {
  watch(
    () => voiceState.errorCode,
    (code) => {
      if (code === "IDENTITY_SECURITY_LEVEL_TOO_LOW") {
        // A raised identity must be saved to be used on the retry. The error stays, so a cancel still explains the refusal.
        if (voiceState.requiredIdentityLevel > 0 && isLocalPersistenceAvailable()) {
          identityLevelDialog.level = voiceState.requiredIdentityLevel;
          identityLevelDialog.open = true;
        }
        return;
      }
      if (code !== "SERVER_PASSWORD_REQUIRED" && code !== "INVALID_SERVER_PASSWORD") return;
      serverPasswordDialog.open = true;
      serverPasswordDialog.password = "";
      serverPasswordDialog.errorCode = code;
      clearError();
    },
  );
}
