import { describe, expect, it, vi } from "vitest";
import { generateIdentity } from "../../lib/teamspeak/index.js";
import type { ConsumedInvite, GatewayPolicy } from "./gatewayPolicy.js";
import { JoinService } from "./joinService.js";
import { JoinTicketStore } from "./joinTicket.js";
import { ServerPasswordBackoff } from "./serverPasswordBackoff.js";

vi.mock("../../infra/security/openTargetPolicy.js", () => ({
  resolveSafeOpenTarget: async (target: unknown) => target,
}));

const CONTEXT = { clientIp: "203.0.113.7" };
const RELAY = { id: "relay-1", name: "Relay", relayHost: "relay.example.org", relayPort: 39087 };

interface Setup {
  accessMode?: "fixed" | "open";
  relays?: (typeof RELAY)[];
  invite?: ConsumedInvite | null;
}

function setup({ accessMode = "fixed", relays = [], invite = null }: Setup = {}) {
  const consumeManagedInvite = vi.fn(() => invite);
  const policy = {
    getAccessMode: () => accessMode,
    findAccelerationRelay: (relayId = "") => relays.find((relay) => !relayId || relay.id === relayId),
    consumeManagedInvite,
    resolveServer: (id: string) =>
      id === "main" ? { id, name: "Main", target: { host: "ts.example.org", port: 9987 }, serverPassword: "saved" } : null,
  } as unknown as GatewayPolicy;
  const tickets = new JoinTicketStore();
  const backoff = new ServerPasswordBackoff();
  return { service: new JoinService(policy, tickets, backoff), tickets, backoff, consumeManagedInvite };
}

async function issued(joins: ReturnType<typeof setup>, body: Record<string, unknown>) {
  const result = await joins.service.requestTicket({ nickname: "alice", serverId: "main", ...body }, CONTEXT);
  if (!result.ok) throw new Error(`refused with ${result.code}`);
  return joins.tickets.consume(result.ticket)!;
}

describe("JoinService refusals", () => {
  it("refuses a nickname that is missing, blank or not a string", async () => {
    const { service } = setup();
    for (const nickname of [undefined, "", "   ", 42]) {
      expect(await service.requestTicket({ nickname, serverId: "main" }, CONTEXT)).toEqual({ ok: false, code: "INVALID_NICKNAME" });
    }
  });

  it("refuses acceleration when no relay is configured or the named one is not", async () => {
    const { service } = setup({ relays: [] });
    expect(await service.requestTicket({ nickname: "a", serverId: "main", accelerated: true }, CONTEXT)).toMatchObject({
      code: "ACCELERATION_UNAVAILABLE",
    });
    const withRelay = setup({ relays: [RELAY] });
    expect(await withRelay.service.requestTicket({ nickname: "a", serverId: "main", accelerationRelayId: "other" }, CONTEXT)).toMatchObject(
      {
        code: "ACCELERATION_UNAVAILABLE",
      },
    );
  });

  it("looks at the nickname before acceleration, and at both before it uses up an invite", async () => {
    const joins = setup({ invite: { target: { host: "ts.example.org", port: 9987 }, serverPassword: "", channel: "" } });
    expect(await joins.service.requestTicket({ nickname: "", accelerated: true, invite: "token" }, CONTEXT)).toMatchObject({
      code: "INVALID_NICKNAME",
    });
    expect(await joins.service.requestTicket({ nickname: "a", accelerated: true, invite: "token" }, CONTEXT)).toMatchObject({
      code: "ACCELERATION_UNAVAILABLE",
    });
    expect(joins.consumeManagedInvite).not.toHaveBeenCalled();
  });

  it("refuses an invite the policy does not accept, whatever address comes with it", async () => {
    const { service } = setup({ accessMode: "open", invite: null });
    expect(await service.requestTicket({ nickname: "a", invite: "gone", target: "voice.example.org:9987" }, CONTEXT)).toEqual({
      ok: false,
      code: "INVITE_INVALID",
    });
  });

  it("refuses a server that is unknown and a typed address unless access is open", async () => {
    const fixed = setup();
    expect(await fixed.service.requestTicket({ nickname: "a", serverId: "gone" }, CONTEXT)).toMatchObject({ code: "TARGET_NOT_ALLOWED" });
    expect(await fixed.service.requestTicket({ nickname: "a", target: "voice.example.org:9987" }, CONTEXT)).toMatchObject({
      code: "TARGET_NOT_ALLOWED",
    });
    const open = setup({ accessMode: "open" });
    expect(await open.service.requestTicket({ nickname: "a", target: "voice.example.org:9987" }, CONTEXT)).toMatchObject({ ok: true });
  });

  it("makes a visitor wait after the server rejected a typed password, and tells for how long", async () => {
    const joins = setup();
    const first = await issued(joins, { serverPassword: "guess" });
    first.reportPasswordOutcome?.(false);
    const retry = await joins.service.requestTicket({ nickname: "a", serverId: "main", serverPassword: "again" }, CONTEXT);
    expect(retry).toMatchObject({ ok: false, code: "RATE_LIMITED" });
    expect(retry.ok ? 0 : retry.retryAfterSeconds).toBeGreaterThan(0);
  });
});

describe("JoinService tickets", () => {
  it("keeps the saved password of a listed server unless the visitor types another", async () => {
    const joins = setup();
    expect((await issued(joins, {})).serverPassword).toBe("saved");
    expect((await issued(joins, { serverPassword: "  " })).serverPassword).toBe("saved");
    const typed = await issued(joins, { serverPassword: "mine" });
    expect(typed.serverPassword).toBe("mine");
    expect(typed.reportPasswordOutcome).toBeTypeOf("function");
  });

  it("takes target, password and channel from an invite and lets the visitor's channel win", async () => {
    const invite = { target: { host: "invite.example.org", port: 1 }, serverPassword: "invite-pass", channel: "Lobby" };
    const joins = setup({ invite });
    const plain = await issued(joins, { invite: "token", serverId: undefined, serverPassword: "typed" });
    expect(plain).toMatchObject({ target: invite.target, serverPassword: "invite-pass", channel: "Lobby" });
    expect(plain.reportPasswordOutcome).toBeUndefined();
    expect(joins.consumeManagedInvite).toHaveBeenCalledWith("token", CONTEXT.clientIp);
    expect((await issued(joins, { invite: "token", channel: "Mine" })).channel).toBe("Mine");
  });

  it("cuts the nickname and channel to size and leaves out an empty channel", async () => {
    const joins = setup();
    const ticket = await issued(joins, { nickname: `  ${"n".repeat(80)}  `, channel: "  " });
    expect(ticket.nickname).toBe("n".repeat(30));
    expect(ticket).not.toHaveProperty("channel");
    expect((await issued(joins, { channel: "c".repeat(150) })).channel).toBe("c".repeat(100));
  });

  it("carries a readable identity as a parsed one and drops one that cannot be read", async () => {
    const joins = setup();
    const identity = generateIdentity(8);
    const kept = await issued(joins, { identity: identity.toString() });
    expect(kept.identity?.toString()).toBe(identity.toString());
    expect(kept.rememberIdentity).toBe(true);
    for (const bad of ["garbage", "x".repeat(8193), 7]) {
      const dropped = await issued(joins, { identity: bad });
      expect(dropped).not.toHaveProperty("identity");
      expect(dropped).not.toHaveProperty("rememberIdentity");
    }
    expect(await issued(joins, { rememberIdentity: true })).toMatchObject({ rememberIdentity: true });
  });

  it("marks acceleration and the relay the visitor named", async () => {
    const joins = setup({ relays: [RELAY] });
    expect(await issued(joins, { accelerated: true })).toMatchObject({ accelerated: true });
    expect(await issued(joins, { accelerationRelayId: RELAY.id })).toMatchObject({ accelerated: true, accelerationRelayId: RELAY.id });
    expect(await issued(joins, {})).not.toHaveProperty("accelerated");
  });
});
