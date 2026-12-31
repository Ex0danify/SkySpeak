import type { VoiceConnection } from "../voiceTypes.js";
import { syncChatState, syncPermissions } from "../selfActivity.js";
import { announceGroupChange, syncGroups } from "./voiceGroups.js";

/** Follows what the server changes about our rights and groups, call it before connect(). */
export function registerServerChanges(ctx: VoiceConnection): void {
  ctx.tsClient.on("permissionsChanged", () => {
    syncChatState(ctx);
    syncPermissions(ctx);
  });
  ctx.tsClient.on("groupsChanged", () => syncGroups(ctx));
  ctx.tsClient.on("groupChanged", (change) => announceGroupChange(ctx, change));
}
