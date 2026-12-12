import type { AdminLiveSession } from "@protocol/http";

/** The console shows no audio counters of a live session. */
export type AdminSession = Omit<AdminLiveSession, "audio">;
export type {
  AdminInvite as ManagedInvite,
  AdminServer,
  AdminConnectionAudio,
  AdminConnectionAudioPath,
  AdminConnectionClient,
  AdminConnectionIce,
  AdminConnectionRecord,
  AdminEvent,
  AdminEventCategory,
  AdminEventSeverity,
} from "@protocol/http";
