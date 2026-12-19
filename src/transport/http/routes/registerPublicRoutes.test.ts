import express from "express";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubLogger } from "../../../../test/support/adminService.js";
import type { GatewayPolicy } from "../../../modules/join/index.js";
import type { WebServerOptions } from "../webServerOptions.js";
import { registerPublicRoutes } from "./registerPublicRoutes.js";

const COOKIE = "skyspeak_visitor_number";
const servers: Server[] = [];

afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

async function serve(overrides: Partial<WebServerOptions> = {}) {
  const logger = stubLogger();
  const policy = { getPublicConfig: () => ({ siteName: "Test" }), getAccelerationRelayOptions: () => [] } as unknown as GatewayPolicy;
  const app = express();
  registerPublicRoutes(app, { policy, ...overrides } as WebServerOptions, logger);
  const server = createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    logger,
    get: (path: string, cookie?: string) => fetch(`${url}${path}`, cookie ? { headers: { cookie } } : undefined),
  };
}

describe("/health", () => {
  it("names the version, and a default when the gateway was started without one", async () => {
    expect(await (await (await serve({ version: "1.2.3" })).get("/health")).json()).toEqual({ status: "ok", version: "1.2.3" });
    expect(await (await (await serve()).get("/api/health")).json()).toEqual({ status: "ok", version: "0.1.0" });
  });
});

describe("the visitor number of /api/public-config", () => {
  it("is left out when the gateway does not number visitors", async () => {
    const response = await (await serve()).get("/api/public-config");
    expect(response.headers.get("set-cookie")).toBeNull();
    const body = await response.json();
    expect(body).not.toHaveProperty("visitorNumber");
    expect(body).not.toHaveProperty("visitorTotal");
  });

  it("marks the cookie Secure when the gateway serves HTTPS", async () => {
    const { get } = await serve({ nextVisitorNumber: () => 4, certDir: "/certs" });
    expect((await get("/api/public-config")).headers.get("set-cookie")).toMatch(/; Secure$/);
  });

  it("finds its cookie between others and does not number that visitor again", async () => {
    const nextVisitorNumber = vi.fn(() => 99);
    const { get } = await serve({ nextVisitorNumber });
    const response = await get("/api/public-config", `junk; theme=dark; ${COOKIE}=7`);
    expect(await response.json()).toMatchObject({ visitorNumber: 7 });
    expect(nextVisitorNumber).not.toHaveBeenCalled();
  });

  it("numbers a visitor whose cookies hold none of its own", async () => {
    const { get } = await serve({ nextVisitorNumber: () => 5 });
    expect(await (await get("/api/public-config", "theme=dark")).json()).toMatchObject({ visitorNumber: 5 });
  });

  it("answers without a number, and says why in the log, when numbering fails", async () => {
    const { get, logger } = await serve({
      nextVisitorNumber: () => {
        throw new Error("database is locked");
      },
    });
    const response = await get("/api/public-config");
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await response.json()).not.toHaveProperty("visitorNumber");
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ err: expect.any(Error) }), "Visitor number could not be assigned");
  });
});

describe("the visitor total of /api/public-config", () => {
  it("is the visitor's own number when nothing counts the visitors", async () => {
    const { get } = await serve({ nextVisitorNumber: () => 3 });
    expect(await (await get("/api/public-config")).json()).toMatchObject({ visitorNumber: 3, visitorTotal: 3 });
  });

  it("comes from the counter when there is one", async () => {
    const { get } = await serve({ nextVisitorNumber: () => 3, visitorCount: () => 120 });
    expect(await (await get("/api/public-config")).json()).toMatchObject({ visitorNumber: 3, visitorTotal: 120 });
  });

  it("is left out when the counter answers something that is not a count", async () => {
    for (const count of [-1, 1.5, Number.NaN]) {
      const { get } = await serve({ visitorCount: () => count });
      expect(await (await get("/api/public-config")).json(), String(count)).not.toHaveProperty("visitorTotal");
    }
  });

  it("is left out, and logged, when the counter fails", async () => {
    const { get, logger } = await serve({
      visitorCount: () => {
        throw new Error("database is locked");
      },
    });
    expect(await (await get("/api/public-config")).json()).not.toHaveProperty("visitorTotal");
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ err: expect.any(Error) }), "Visitor total could not be read");
  });
});
