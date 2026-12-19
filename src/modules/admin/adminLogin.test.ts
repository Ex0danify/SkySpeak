import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubLogger } from "../../../test/support/adminService.js";
import { useDatabaseFixture } from "../../../test/support/database.js";
import { AdminLogin } from "./adminLogin.js";
import { AdminRecordsService } from "./adminRecordsService.js";
import { AdminLoginRateLimiter } from "./loginRateLimit.js";

const fixture = useDatabaseFixture();

function setup(options: { initialized?: boolean } = {}) {
  const records = new AdminRecordsService(fixture.open());
  const accounts = {
    isInitialized: vi.fn(() => options.initialized ?? true),
    verifyPassword: vi.fn(async (_username: string, password: string) => password === "right"),
  };
  const logger = stubLogger();
  const login = new AdminLogin(accounts, records, new AdminLoginRateLimiter(), logger);
  const events = () => records.listAudit({ limit: 50, offset: 0 }).events;
  return { login, accounts, logger, events };
}

async function fail(login: AdminLogin, peer = "peer-1"): Promise<boolean> {
  const attempt = login.verify(peer, "admin", "wrong", "198.51.100.4");
  await vi.advanceTimersByTimeAsync(2000);
  return attempt;
}

describe("AdminLogin", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("refuses before any account exists, without counting an attempt", () => {
    const { login, accounts } = setup({ initialized: false });
    expect(login.refusal("peer-1")).toEqual({ code: "NOT_INITIALIZED" });
    expect(accounts.verifyPassword).not.toHaveBeenCalled();
  });

  it("lets a peer in until it has failed five times, then says how long to wait", async () => {
    const { login } = setup();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(login.refusal("peer-1"), `attempt ${attempt + 1}`).toBeNull();
      await fail(login);
    }
    const refusal = login.refusal("peer-1");
    expect(refusal).toMatchObject({ code: "RATE_LIMITED" });
    expect(refusal && "retryAfterMs" in refusal ? refusal.retryAfterMs : 0).toBeGreaterThan(0);
    expect(login.refusal("peer-2")).toBeNull();
  });

  it("audits and logs a wrong password, and keeps the peer waiting before it answers", async () => {
    const { login, logger, events } = setup();
    let answered = false;
    const attempt = login.verify("peer-1", "mallory", "wrong", "203.0.113.9").then((ok) => {
      answered = true;
      return ok;
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(answered).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    await expect(attempt).resolves.toBe(false);
    expect(events().map((entry) => [entry.event, entry.details])).toEqual([
      ["ADMIN_LOGIN_FAILED", { username: "mallory", ip: "203.0.113.9" }],
    ]);
    expect(logger.warn).toHaveBeenCalledWith("Administrator login failed");
  });

  it("audits a sign-in and forgets the failures before it", async () => {
    const { login, events } = setup();
    for (let attempt = 0; attempt < 4; attempt += 1) await fail(login);
    await expect(login.verify("peer-1", "admin", "right", "198.51.100.4")).resolves.toBe(true);
    expect(events()[0]).toMatchObject({ event: "ADMIN_LOGIN_SUCCEEDED", details: { ip: "198.51.100.4" } });
    for (let attempt = 0; attempt < 4; attempt += 1) await fail(login);
    expect(login.refusal("peer-1")).toBeNull();
  });
});
