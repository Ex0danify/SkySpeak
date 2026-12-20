import type { Response, Router } from "express";
import { resolveClientIp } from "../../../infra/http/clientIp.js";
import { requireCsrf, requireSameOrigin, sendAdminError } from "../adminMiddleware.js";
import { asRecord, readServerInput, readSettingsInput, readString } from "../adminRequestParsing.js";
import type { AdminRouterOptions } from "../adminRouterOptions.js";
import {
  ADMIN_PATHS,
  type AdminConnectionTest,
  type AdminConnectionTestRequest,
  type AdminRefusal,
  type AdminServerOrderRequest,
  type AdminServerRequest,
  type AdminServerSaved,
  type AdminServers,
  type AdminServersSaved,
  type AdminSettings,
  type AdminSettingsRequest,
  type AdminSettingsSaved,
} from "../../../protocol/http/index.js";
import { AdminInputError } from "../adminService.js";
import { TeamSpeakProbeError } from "../../teamspeak/index.js";

/** Gateway settings, the TeamSpeak server list and its connection tests. */
export function registerServerRoutes(router: Router, options: AdminRouterOptions): void {
  router.get(ADMIN_PATHS.settings, (_request, response: Response<AdminSettings>) => {
    response.json(options.service.getAdminSettings());
  });

  router.put(
    ADMIN_PATHS.settings,
    requireSameOrigin,
    requireCsrf(options.sessions),
    (request, response: Response<AdminSettingsSaved | AdminRefusal>) => {
      try {
        options.service.updateSettings(
          readSettingsInput(asRecord<AdminSettingsRequest>(request.body)),
          resolveClientIp(request, options.trustProxy),
        );
        response.json({ ok: true, settings: options.service.getAdminSettings() });
      } catch (error: unknown) {
        sendAdminError(response, error);
      }
    },
  );

  // The test only sends the first handshake packets and logs no client in, so the request carries
  // just the target and no server password. Nothing is kept, the dialog tests values that are not saved yet.
  router.post(ADMIN_PATHS.addressTest, requireSameOrigin, requireCsrf(options.sessions), async (request, response) => {
    await runProbe(response, () =>
      options.service.testConnection(readString(asRecord<AdminConnectionTestRequest>(request.body), "target", 300)),
    );
  });

  router.get(ADMIN_PATHS.servers, (_request, response: Response<AdminServers>) => {
    response.json({ servers: options.service.listServers() });
  });

  router.post(
    ADMIN_PATHS.servers,
    requireSameOrigin,
    requireCsrf(options.sessions),
    (request, response: Response<AdminServerSaved | AdminRefusal>) => {
      try {
        const server = options.service.createServer(
          readServerInput(asRecord<AdminServerRequest>(request.body)),
          resolveClientIp(request, options.trustProxy),
        );
        response.status(201).json({ ok: true, server, servers: options.service.listServers() });
      } catch (error: unknown) {
        sendAdminError(response, error);
      }
    },
  );

  // Before `/servers/:id`, which would take "order" for an id.
  router.put(
    ADMIN_PATHS.serverOrder,
    requireSameOrigin,
    requireCsrf(options.sessions),
    (request, response: Response<AdminServersSaved | AdminRefusal>) => {
      try {
        options.service.reorderServers(asRecord<AdminServerOrderRequest>(request.body).ids, resolveClientIp(request, options.trustProxy));
        response.json({ ok: true, servers: options.service.listServers() });
      } catch (error: unknown) {
        sendAdminError(response, error);
      }
    },
  );

  router.put(
    ADMIN_PATHS.server,
    requireSameOrigin,
    requireCsrf(options.sessions),
    (request, response: Response<AdminServerSaved | AdminRefusal>) => {
      try {
        const server = options.service.updateServer(
          readServerId(request.params.id),
          readServerInput(asRecord<AdminServerRequest>(request.body)),
          resolveClientIp(request, options.trustProxy),
        );
        response.json({ ok: true, server, servers: options.service.listServers() });
      } catch (error: unknown) {
        sendAdminError(response, error);
      }
    },
  );

  router.delete(
    ADMIN_PATHS.server,
    requireSameOrigin,
    requireCsrf(options.sessions),
    (request, response: Response<AdminServersSaved | AdminRefusal>) => {
      try {
        options.service.removeServer(readServerId(request.params.id), resolveClientIp(request, options.trustProxy));
        response.json({ ok: true, servers: options.service.listServers() });
      } catch (error: unknown) {
        sendAdminError(response, error);
      }
    },
  );

  router.post(ADMIN_PATHS.serverTest, requireSameOrigin, requireCsrf(options.sessions), async (request, response) => {
    await runProbe(response, () => options.service.testServer(readServerId(request.params.id)));
  });
}

function readServerId(value: unknown): string {
  if (typeof value !== "string" || !/^server-[a-z0-9-]{1,100}$/i.test(value))
    throw new AdminInputError("SERVER_NOT_FOUND", "Server not found");
  return value;
}

async function runProbe(response: Response<AdminConnectionTest | AdminRefusal>, test: () => Promise<AdminConnectionTest>): Promise<void> {
  try {
    response.json(await test());
  } catch (error: unknown) {
    // The test turns every other probe failure into a result, one that escapes it is internal.
    if (error instanceof TeamSpeakProbeError) {
      response.status(400).json({ ok: false, code: "INTERNAL_ERROR" });
      return;
    }
    sendAdminError(response, error);
  }
}
