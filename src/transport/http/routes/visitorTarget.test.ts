import { describe, expect, it, vi } from "vitest";
import type { GatewayPolicy } from "../../../modules/join/index.js";
import { resolveVisitorTarget, TargetNotAllowedError } from "./visitorTarget.js";

vi.mock("../../../infra/security/openTargetPolicy.js", () => ({
  resolveSafeOpenTarget: async (target: unknown) => target,
}));

// Only the two methods the target decision reads, the rest of the port is not needed here.
function policyOf(accessMode: "fixed" | "open"): GatewayPolicy {
  return {
    getAccessMode: () => accessMode,
    resolveServer: (id: string) =>
      id === "known" ? { id, name: "Known", target: { host: "ts.example.org", port: 9987 }, serverPassword: "secret" } : null,
  } as unknown as GatewayPolicy;
}

describe("resolveVisitorTarget", () => {
  it("takes a listed server with its saved password", async () => {
    const visitor = await resolveVisitorTarget(policyOf("fixed"), { serverId: "known" });
    expect(visitor).toEqual({ target: { host: "ts.example.org", port: 9987 }, serverPassword: "secret", listed: true });
  });

  it("refuses an id the policy does not know", async () => {
    await expect(resolveVisitorTarget(policyOf("open"), { serverId: "gone" })).rejects.toBeInstanceOf(TargetNotAllowedError);
  });

  it("takes a typed address only when access is open", async () => {
    const visitor = await resolveVisitorTarget(policyOf("open"), { target: "voice.example.org:9988" });
    expect(visitor).toEqual({ target: { host: "voice.example.org", port: 9988 }, serverPassword: "", listed: false });
    await expect(resolveVisitorTarget(policyOf("fixed"), { target: "voice.example.org:9988" })).rejects.toBeInstanceOf(
      TargetNotAllowedError,
    );
  });

  it("refuses a request that names no server", async () => {
    await expect(resolveVisitorTarget(policyOf("open"), {})).rejects.toBeInstanceOf(TargetNotAllowedError);
  });
});
