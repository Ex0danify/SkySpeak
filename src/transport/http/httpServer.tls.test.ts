import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubLogger } from "../../../test/support/adminService.js";
import { stubWebServerOptions } from "../../../test/support/webServerOptions.js";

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

    createWebServer(stubWebServerOptions({ certDir: dir, logger }));

    expect(captured.tls?.cert.toString()).toBe("certificate text");
    expect(captured.tls?.key.toString()).toBe("key text");
    expect(logger.info).toHaveBeenCalledWith("HTTPS enabled");
  });
});
