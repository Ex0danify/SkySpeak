import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubLogger } from "../../../test/support/adminService.js";
import type { AdminRecordsService, AdminService } from "../../modules/admin/index.js";
import { JoinTicketStore, type GatewayPolicy } from "../../modules/join/index.js";

const captured = vi.hoisted(() => ({ tls: undefined as { cert: Buffer; key: Buffer } | undefined }));

// No certificate can be made without openssl, so the HTTPS server is swapped for a plain one that reports its options.
vi.mock("node:https", async () => {
  const http = await import("node:http");
  return {
    default: {},
    createServer: (tls: { cert: Buffer; key: Buffer }, app: Parameters<typeof http.createServer>[1]) => {
      captured.tls = tls;
      return http.createServer(app);
    },
  };
});

const { createWebServer } = await import("./httpServer.js");

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("createWebServer with a certificate directory", () => {
  it("serves over TLS with the cert.pem and key.pem it finds there, and says so", () => {
    const dir = mkdtempSync(join(tmpdir(), "skyspeak-tls-"));
    dirs.push(dir);
    writeFileSync(join(dir, "cert.pem"), "certificate text");
    writeFileSync(join(dir, "key.pem"), "key text");
    const logger = stubLogger();

    createWebServer({
      port: 0,
      certDir: dir,
      trustProxy: false,
      configured: { screenShareIceServers: false, webrtcStunServers: false },
      voiceBridgeOptions: { joinTickets: new JoinTicketStore() },
      policy: {} as GatewayPolicy,
      adminService: {} as AdminService,
      adminRecords: {} as AdminRecordsService,
      logger,
    });

    expect(captured.tls?.cert.toString()).toBe("certificate text");
    expect(captured.tls?.key.toString()).toBe("key text");
    expect(logger.info).toHaveBeenCalledWith("HTTPS enabled");
  });
});
