import { reactive } from "vue";
import { defineStore } from "pinia";
import { useAdminSessionStore } from "@/features/admin/core/adminSession.js";
import { ADMIN_PATHS, adminUrl, type AdminOverview, type AdminOverviewServer } from "@protocol/http";

function initialOverview() {
  return {
    gateway: { version: "", uptimeSeconds: 0 },
    servers: [] as AdminOverviewServer[],
    sessions: { active: 0, peak: 0, limit: 100 },
    invites: { active: 0 },
  };
}

/** The overview page's data: gateway, server and session status and the active invites. */
export const useAdminOverviewStore = defineStore("adminOverview", () => {
  const session = useAdminSessionStore();

  const overview = reactive(initialOverview());

  async function loadOverview() {
    Object.assign(overview, await session.getJson<AdminOverview>(adminUrl(ADMIN_PATHS.overview)));
  }

  /** Back to the empty state for logout, setup stores have no `$reset`. */
  function reset() {
    Object.assign(overview, initialOverview());
  }

  return { overview, loadOverview, reset };
});
