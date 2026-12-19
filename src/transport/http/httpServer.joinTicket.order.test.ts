import { describe, expect, it } from "vitest";
import { DEFAULT_SERVER_ID, serverInput } from "../../../test/support/adminService.js";
import { type Gateway, useGateway } from "../../../test/support/gateway.js";
import { configure, issued, post } from "../../../test/support/joinTicket.js";

const gateways = useGateway();
const RATE_LIMIT = 30;

async function inviteToken(gateway: Gateway): Promise<string> {
  const admin = await gateway.adminLogin();
  const created = (await (
    await admin.post("invites", { serverId: DEFAULT_SERVER_ID, channel: "Room A", expiresInHours: 1, maxUses: 1 })
  ).json()) as { token: string };
  return created.token;
}

// When a request breaks two rules, the client sees the error of the earlier check. These tests pin that order.
describe("which refusal wins when a request breaks several rules", () => {
  it("answers 403 before 503 when the origin is wrong on a gateway that is not set up", async () => {
    const gateway = await gateways.start({ initialize: false });
    const response = await fetch(`${gateway.url}/api/join-ticket`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example" },
      body: JSON.stringify({ nickname: "alice" }),
    });
    expect(response.status).toBe(403);
  });

  it("answers 503 before the rate limit and does not count those requests", async () => {
    const gateway = await gateways.start({ initialize: false });
    for (let i = 0; i < RATE_LIMIT + 1; i++) expect((await post(gateway, { nickname: "alice" })).status).toBe(503);
  });

  it("answers 429 before it looks at the nickname", async () => {
    const gateway = await gateways.start();
    for (let i = 0; i < RATE_LIMIT; i++) await post(gateway, { nickname: "" });
    expect(await post(gateway, { nickname: "" })).toMatchObject({ status: 429, body: { code: "RATE_LIMITED" } });
  });

  it("answers INVALID_NICKNAME before ACCELERATION_UNAVAILABLE", async () => {
    const gateway = await gateways.start();
    expect(await post(gateway, { nickname: "", accelerated: true })).toMatchObject({ status: 400, body: { code: "INVALID_NICKNAME" } });
  });

  it("answers INVALID_NICKNAME without using up the invite", async () => {
    const gateway = await gateways.start();
    const token = await inviteToken(gateway);
    expect(await post(gateway, { nickname: " ", invite: token })).toMatchObject({ status: 400, body: { code: "INVALID_NICKNAME" } });
    expect((await post(gateway, { nickname: "a", invite: token })).status).toBe(201);
  });

  it("answers INVITE_INVALID before it looks at the typed address", async () => {
    const gateway = await gateways.start();
    configure(gateway, { accessMode: "open" });
    expect(await post(gateway, { nickname: "a", invite: "no-such-invite", target: "10.0.0.5:9987" })).toMatchObject({
      status: 400,
      body: { code: "INVITE_INVALID" },
    });
  });

  it("lets a valid invite decide the target, so a typed address and password are not looked at", async () => {
    const gateway = await gateways.start();
    configure(gateway, { target: "8.8.8.8:9988", accessMode: "open", passwordAction: "replace", serverPassword: "admin-pass" });
    const token = await inviteToken(gateway);
    const payload = await issued(gateway, { nickname: "a", invite: token, target: "10.0.0.5:9987", serverPassword: "typed" });
    expect(payload).toMatchObject({ target: { host: "8.8.8.8", port: 9988 }, serverPassword: "admin-pass" });
    expect(payload).not.toHaveProperty("reportPasswordOutcome");
  });
});

describe("the wait after a wrong server password", () => {
  it("applies to the server that rejected it and to no other", async () => {
    const gateway = await gateways.start();
    configure(gateway, { target: "8.8.8.8:9988", accessMode: "fixed" });
    const other = gateway.adminService.createServer(serverInput({ name: "Other", target: "9.9.9.9:9" }));
    const first = await issued(gateway, { nickname: "a", serverPassword: "guess" });
    first.reportPasswordOutcome?.(false);
    expect((await post(gateway, { nickname: "a", serverPassword: "guess2" })).status).toBe(429);
    expect((await post(gateway, { nickname: "a", serverId: other.id, serverPassword: "guess2" })).status).toBe(201);
  });

  it("is lifted by an accepted password", async () => {
    const gateway = await gateways.start();
    configure(gateway, { target: "8.8.8.8:9988", accessMode: "fixed" });
    const failed = await issued(gateway, { nickname: "a", serverPassword: "guess" });
    failed.reportPasswordOutcome?.(false);
    expect((await post(gateway, { nickname: "a", serverPassword: "guess2" })).status).toBe(429);
    failed.reportPasswordOutcome?.(true);
    expect((await post(gateway, { nickname: "a", serverPassword: "guess2" })).status).toBe(201);
  });

  it("does not slow a join with an invite, which never carries a typed password", async () => {
    const gateway = await gateways.start();
    const failed = await issued(gateway, { nickname: "a", serverPassword: "guess" });
    failed.reportPasswordOutcome?.(false);
    const token = await inviteToken(gateway);
    expect((await post(gateway, { nickname: "a", invite: token, serverPassword: "guess2" })).status).toBe(201);
  });
});
