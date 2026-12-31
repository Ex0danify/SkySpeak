import type { Page } from "@playwright/test";
import type { AdminLoginSessionState, PublicConfig } from "../../src/protocol/http";
import {
  audit,
  connections,
  diagnostics,
  invites,
  overview,
  probeAnswered,
  probeSilent,
  server,
  servers,
  sessions,
} from "./cannedAdminData";

// Canned /api responses for the visual and accessibility tests, so the guest page and the authenticated admin screens render
// without a gateway that has real data. What the admin pages show is in `cannedAdminData.ts`.

export const publicConfig = {
  version: "0.0.0-snapshot",
  initialized: true,
  siteName: "SkySpeak",
  welcomeTexts: {
    en: "Welcome to SkySpeak",
    de: "Willkommen bei SkySpeak",
  },
  privacyNoticeUrl: "",
  accessMode: "fixed",
  servers: [
    { id: "server-main", name: "Main server" },
    { id: "server-lan", name: "LAN party" },
  ],
  visitorNumber: 1234,
  visitorTotal: 5678,
  accelerationAvailable: false,
  accelerationRelays: [],
} satisfies PublicConfig;

export interface Screen {
  id: string;
  path: string;
  langs: string[];
  admin?: boolean;
}

export const adminScreens: Screen[] = [
  { id: "admin-dashboard", path: "/admin", langs: ["en", "de"], admin: true },
  { id: "admin-gateway", path: "/admin/gateway", langs: ["en", "de"], admin: true },
  { id: "admin-web", path: "/admin/web", langs: ["en", "de"], admin: true },
  { id: "admin-users", path: "/admin/users", langs: ["en", "de"], admin: true },
  { id: "admin-users-invites", path: "/admin/users/invites", langs: ["en", "de"], admin: true },
  { id: "admin-users-sessions", path: "/admin/users/sessions", langs: ["en", "de"], admin: true },
  { id: "admin-diagnostics", path: "/admin/diagnostics", langs: ["en", "de"], admin: true },
  { id: "admin-diagnostics-events", path: "/admin/diagnostics/events", langs: ["en", "de"], admin: true },
];

// Returns [status, body] for an authenticated admin request, or null when not mocked.
export function adminApi(pathname: string): [number, unknown] | null {
  if (pathname === "/api/admin/session")
    return [
      200,
      { initialized: true, authenticated: true, mustChangePassword: false, csrfToken: "snapshot-csrf" } satisfies AdminLoginSessionState,
    ];
  if (pathname === "/api/admin/overview") return [200, overview];
  if (pathname === "/api/admin/server") return [200, server];
  if (pathname === "/api/admin/servers") return [200, servers];
  if (pathname === "/api/admin/servers/server-main/test") return [200, probeAnswered];
  if (pathname === "/api/admin/servers/server-lan/test") return [200, probeSilent];
  if (pathname === "/api/admin/sessions") return [200, sessions];
  if (pathname === "/api/admin/invites") return [200, invites];
  if (pathname === "/api/admin/diagnostics") return [200, diagnostics];
  if (pathname === "/api/admin/connections") return [200, connections];
  if (pathname === "/api/admin/audit") return [200, audit];
  return null;
}

/**
 * Before the first navigation: the language and theme the page starts in, and the canned `/api`
 * answers (`admin` adds the signed-in console's). Whatever else asks for `/api` gets a 404.
 */
export async function useCannedApi(page: Page, { lang, theme, admin }: { lang: string; theme: string; admin?: boolean }): Promise<void> {
  await page.addInitScript(
    ({ language, themeMode }) => {
      try {
        localStorage.setItem("skyspeak:language", language);
        localStorage.setItem("skyspeak:theme", themeMode);
      } catch {
        // storage unavailable
      }
    },
    { language: lang, themeMode: theme },
  );
  await page.context().route("**/api/**", (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    // The Join page polls this; without it the gateway status sits offline and its retry countdown ticks under the screenshot.
    if (pathname === "/api/health") return json(200, { status: "ok", version: "0.0.0-test" });
    if (pathname === "/api/public-config") return json(200, publicConfig);
    const authenticated = admin ? adminApi(pathname) : null;
    if (authenticated) return json(authenticated[0], authenticated[1]);
    if (pathname === "/api/admin/session")
      return json(200, { initialized: true, authenticated: false, mustChangePassword: false } satisfies AdminLoginSessionState);
    return json(404, { error: "NOT_MOCKED" });
  });
}
