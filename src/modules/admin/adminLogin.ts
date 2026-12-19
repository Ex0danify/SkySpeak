import type { Logger } from "../../infra/logging/logger.js";
import type { AdminRecordsService } from "./adminRecordsService.js";
import type { AdminService } from "./adminService.js";
import { type AdminLoginRateLimiter, waitFor } from "./loginRateLimit.js";

export type LoginRefusal = { code: "NOT_INITIALIZED" } | { code: "RATE_LIMITED"; retryAfterMs: number };

/** The sign-in rules: no account yet, too many tries, a wrong password. The route only reads the form and answers. */
export class AdminLogin {
  constructor(
    private readonly accounts: Pick<AdminService, "isInitialized" | "verifyPassword">,
    private readonly records: AdminRecordsService,
    private readonly limiter: AdminLoginRateLimiter,
    private readonly logger: Logger,
  ) {}

  /** Checked before the form is read, so a request that is refused costs nothing. */
  refusal(peer: string): LoginRefusal | null {
    if (!this.accounts.isInitialized()) return { code: "NOT_INITIALIZED" };
    const retryAfterMs = this.limiter.retryAfterMs(peer);
    return retryAfterMs > 0 ? { code: "RATE_LIMITED", retryAfterMs } : null;
  }

  async verify(peer: string, username: string, password: string, ip: string): Promise<boolean> {
    // Count the attempt before the slow hash so concurrent requests cannot outrun the limit; a success clears it.
    const delayMs = this.limiter.recordFailure(peer);
    if (!(await this.accounts.verifyPassword(username, password))) {
      await waitFor(delayMs);
      this.records.recordLoginFailed(username, ip);
      this.logger.warn("Administrator login failed");
      return false;
    }
    this.limiter.recordSuccess(peer);
    this.records.recordLoginSucceeded(ip);
    return true;
  }
}
