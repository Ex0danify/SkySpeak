import express from "express";
import { readCookie } from "../../../infra/http/readCookie.js";
import type { Logger } from "../../../infra/logging/logger.js";
import { API_PATHS, type HealthResponse, type PublicConfig } from "../../../protocol/http/index.js";
import type { WebServerOptions } from "../webServerOptions.js";

const VISITOR_NUMBER_COOKIE = "skyspeak_visitor_number";

/** The unauthenticated read-only routes: `/health`, `/api/health`, `/api/public-config`. */
export function registerPublicRoutes(app: express.Express, options: WebServerOptions, logger: Logger): void {
  const healthHandler = (_request: express.Request, response: express.Response<HealthResponse>): void => {
    response.json({ status: "ok", version: options.version ?? "0.1.0" });
  };
  app.get("/health", healthHandler);
  app.get(API_PATHS.health, healthHandler);

  app.get(API_PATHS.publicConfig, (request, response: express.Response<PublicConfig>) => {
    response.setHeader("Cache-Control", "no-store");
    const acceleration = options.policy.getAccelerationRelayOptions();
    let visitorNumber = readVisitorNumberCookie(request.header("cookie"));
    if (visitorNumber === null && options.nextVisitorNumber) {
      try {
        visitorNumber = options.nextVisitorNumber();
        response.setHeader(
          "Set-Cookie",
          `${VISITOR_NUMBER_COOKIE}=${visitorNumber}; Max-Age=31536000; Path=/; SameSite=Lax${options.certDir ? "; Secure" : ""}`,
        );
      } catch (error: unknown) {
        logger.warn({ err: error }, "Visitor number could not be assigned");
      }
    }
    let visitorTotal: number | null = null;
    if (options.visitorCount) {
      try {
        const count = options.visitorCount();
        if (Number.isSafeInteger(count) && count >= 0) visitorTotal = count;
      } catch (error: unknown) {
        logger.warn({ err: error }, "Visitor total could not be read");
      }
    } else if (visitorNumber !== null) {
      visitorTotal = visitorNumber;
    }
    response.json({
      ...options.policy.getPublicConfig(),
      ...(visitorNumber === null ? {} : { visitorNumber }),
      ...(visitorTotal === null ? {} : { visitorTotal }),
      accelerationAvailable: acceleration.length > 0,
      accelerationRelays: acceleration.map((relay) => ({ id: relay.id, name: relay.name })),
    });
  });
}

function readVisitorNumberCookie(header: string | undefined): number | null {
  const value = readCookie(header, VISITOR_NUMBER_COOKIE);
  if (value === null) return null;
  const number = Number.parseInt(value, 10);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}
