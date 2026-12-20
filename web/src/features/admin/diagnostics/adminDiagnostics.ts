import { reactive, ref } from "vue";
import { defineStore } from "pinia";
import { useAdminFeedbackStore } from "@/features/admin/core/adminFeedback.js";
import { adminSiblings } from "@/features/admin/core/adminSiblings.js";
import { useAdminSessionStore } from "@/features/admin/core/adminSession.js";
import { ADMIN_PATHS, adminUrl, type AdminDiagnostics, type AdminRefusalCode } from "@protocol/http";

interface AdminFacts {
  version: string;
  node: string;
  platform: string;
  arch: string;
  schemaVersion: number;
  createdSessions: number;
}

interface DiagnosticsData {
  facts: AdminFacts;
}

function initialDiagnostics(): DiagnosticsData {
  return {
    facts: { version: "", node: "", platform: "", arch: "", schemaVersion: 0, createdSessions: 0 },
  };
}

/** The diagnostics page: runtime facts with the database backup. */
export const useAdminDiagnosticsStore = defineStore("adminDiagnostics", () => {
  const admin = useAdminSessionStore();
  const feedback = useAdminFeedbackStore();

  const diagnosticsLoading = ref(false);
  const diagnostics = reactive(initialDiagnostics());

  /** `silent` is a refresh in the background: no spinner, no banner when it fails. */
  async function loadDiagnostics(silent = false) {
    if (!silent) diagnosticsLoading.value = true;
    await feedback.attempt(
      async () => {
        const { gateway, database, sessions } = await admin.getJson<AdminDiagnostics>(adminUrl(ADMIN_PATHS.diagnostics));
        diagnostics.facts = {
          version: gateway.version,
          node: gateway.node,
          platform: gateway.platform,
          arch: gateway.arch,
          schemaVersion: database.schemaVersion,
          createdSessions: sessions.created,
        };
      },
      () => {
        if (!silent) diagnosticsLoading.value = false;
      },
      silent,
    );
  }

  async function downloadBackup() {
    try {
      const response = await fetch(adminUrl(ADMIN_PATHS.backup), { headers: { accept: "application/octet-stream" } });
      if (!response.ok) throw Object.assign(new Error("BACKUP_FAILED"), { code: "BACKUP_FAILED" satisfies AdminRefusalCode });
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `skyspeak-backup-${new Date().toISOString().slice(0, 10)}.db`;
      anchor.click();
      URL.revokeObjectURL(url);
      // The export is written to the event log, which the page shows.
      await Promise.all([loadDiagnostics(), adminSiblings().loadEvents()]);
    } catch (error) {
      feedback.fail(error);
    }
  }

  /** Back to the empty state for logout, setup stores have no `$reset`. */
  function reset() {
    Object.assign(diagnostics, initialDiagnostics());
    diagnosticsLoading.value = false;
  }

  return { diagnostics, diagnosticsLoading, loadDiagnostics, downloadBackup, reset };
});
