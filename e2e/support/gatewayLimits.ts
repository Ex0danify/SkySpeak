import type { JoinRateLimit, PasswordBackoff } from "../../src/modules/join";

/**
 * Every browser of a worker joins from 127.0.0.1, so join-heavy specs would hit the 30 a minute ticket limit and
 * time out on a different test each run.
 */
export const noJoinRateLimit: JoinRateLimit = { allow: () => true };

/**
 * A wrong server password makes the gateway refuse the next typed one for 5 seconds, which would fail every test that
 * retries with the right password at once. The wait itself is covered by serverPasswordBackoff.test.ts.
 */
export const noPasswordWait: PasswordBackoff = { retryAfterMs: () => 0, recordFailure: () => undefined, recordSuccess: () => undefined };
