import { Router } from "express";
import type { WebServerOptions } from "../../src/transport/http/webServerOptions.js";
import type { GatewayPolicy, JoinService } from "../../src/modules/join/index.js";
import type { IdentityMintQueue } from "../../src/modules/identity/index.js";
import type { VoiceBridge } from "../../src/modules/voice/index.js";
import { stubLogger } from "./adminService.js";

/** Options for a web server test that only looks at how the server is wired: every part is an empty stand-in. */
export function stubWebServerOptions(overrides: Partial<WebServerOptions> = {}): WebServerOptions {
  return {
    port: 0,
    trustProxy: false,
    voiceBridge: { attach: () => undefined, shutdown: async () => undefined } as unknown as VoiceBridge,
    policy: {} as GatewayPolicy,
    joinService: {} as JoinService,
    joinRateLimit: { allow: () => true },
    identityRateLimit: { allow: () => true },
    identityMintQueue: {} as IdentityMintQueue,
    identityLeases: { isLeased: () => false },
    adminRouter: Router(),
    logger: stubLogger(),
    ...overrides,
  };
}
