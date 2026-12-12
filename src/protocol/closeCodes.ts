/**
 * WebSocket close codes the gateway sends. The reason carries the failure code and the browser trusts it first,
 * the number is the fallback for a proxy that drops the reason.
 */
export const GATEWAY_CLOSE = {
  /** A plain leave. The reason is the teardown reason, see CLOSE_REASON. */
  NORMAL: 1000,
  /** The gateway shuts down. */
  GOING_AWAY: 1001,
  /** A protocol error or a client flooding audio frames. */
  POLICY_VIOLATION: 1008,
  JOIN_TICKET_REQUIRED: 4001,
  /** TeamSpeak refused the connection or the gateway could not start it. A `connectionFailed` frame comes first. */
  CONNECT_FAILED: 4003,
  GATEWAY_FULL: 4004,
  IDENTITY_IN_USE: 4005,
  ACCELERATION_UNAVAILABLE: 4006,
  /** The page was built for another protocol version and reloads. */
  PROTOCOL_MISMATCH: 4007,
} as const;

export type GatewayCloseCode = (typeof GATEWAY_CLOSE)[keyof typeof GATEWAY_CLOSE];

/** Close reasons the browser reads to tell a deliberate end from a plain leave. */
export const CLOSE_REASON = {
  ADMIN_TERMINATED: "admin-terminated",
} as const;
