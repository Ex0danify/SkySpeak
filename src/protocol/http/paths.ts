// Where the gateway answers and the web calls.

export const API_PATHS = {
  health: "/api/health",
  publicConfig: "/api/public-config",
  joinTicket: "/api/join-ticket",
  identityMint: "/api/identity",
  identityValidate: "/api/identity/validate",
  identityStatus: "/api/identity/status",
} as const;

export const VOICE_SOCKET_PATH = "/ws/voice";

/** Where the admin router is mounted. */
export const ADMIN_API = "/api/admin";

/** Below `ADMIN_API`, the way the admin router registers them. */
export const ADMIN_PATHS = {
  status: "/status",
  session: "/session",
  login: "/login",
  changePassword: "/change-password",
  logout: "/logout",
  overview: "/overview",
  audit: "/audit",
  connections: "/connections",
  diagnostics: "/diagnostics",
  diagnosticsBundle: "/diagnostics/bundle",
  backup: "/backup",
  invites: "/invites",
  inviteRevoke: "/invites/:id/revoke",
  settings: "/server",
  addressTest: "/server/test",
  servers: "/servers",
  serverOrder: "/servers/order",
  server: "/servers/:id",
  serverTest: "/servers/:id/test",
  sessions: "/sessions",
  sessionTerminate: "/sessions/:id/terminate",
} as const;

/** The address the web calls for an admin route. `id` fills the `:id` of the path. */
export function adminUrl(path: (typeof ADMIN_PATHS)[keyof typeof ADMIN_PATHS], id = ""): string {
  return ADMIN_API + path.replace(":id", encodeURIComponent(id));
}
