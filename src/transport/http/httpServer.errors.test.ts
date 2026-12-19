import { describe, expect, it, vi } from "vitest";
import { useGateway } from "../../../test/support/gateway.js";

const gateways = useGateway();

describe("an error that no route answered", () => {
  it("answers 500 with a JSON code and keeps the message, a path or a stack trace out of the body", async () => {
    const gateway = await gateways.start();
    vi.spyOn(gateway.adminService, "getPublicConfig").mockImplementation(() => {
      throw new Error("secret detail at /srv/skyspeak/data");
    });
    const response = await gateway.request("/api/public-config");
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false, code: "INTERNAL_ERROR" });
    expect(gateway.logger.error).toHaveBeenCalledWith(expect.objectContaining({ err: expect.any(Error) }), "Unhandled request error");
  });

  it("answers the same for something that was thrown without being an Error", async () => {
    const gateway = await gateways.start();
    vi.spyOn(gateway.adminService, "getPublicConfig").mockImplementation(() => {
      throw "plain text";
    });
    const response = await gateway.request("/api/public-config");
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false, code: "INTERNAL_ERROR" });
  });
});

describe("a body the parser cannot read", () => {
  const post = (gateway: Awaited<ReturnType<typeof gateways.start>>, headers: Record<string, string>) =>
    gateway.request("/api/join-ticket", { method: "POST", headers, body: JSON.stringify({ nickname: "a" }) });

  it("answers an encoding it does not know with 400 INVALID_JSON", async () => {
    const gateway = await gateways.start();
    const response = await post(gateway, { "content-type": "application/json", "content-encoding": "rot13" });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false, code: "INVALID_JSON" });
  });

  it("answers a charset it does not support with 400 INVALID_JSON", async () => {
    const gateway = await gateways.start();
    const response = await post(gateway, { "content-type": "application/json; charset=klingon" });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false, code: "INVALID_JSON" });
  });
});
