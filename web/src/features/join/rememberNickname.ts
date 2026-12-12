import { useJoinFormStore } from "@/features/join/stores/joinFormStore";
import { saveLocalPreferences } from "@/shared/services/localPersistence";
import { writeStorage } from "@/shared/services/safeStorage";

/** Makes the name the one the join form and the next visit start with. */
export function rememberNickname(nickname: string): void {
  useJoinFormStore().nickname = nickname;
  writeStorage("skyspeak:nickname", nickname);
  void saveLocalPreferences({ schemaVersion: 1, lastNickname: nickname });
}
