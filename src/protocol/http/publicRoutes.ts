import type { JoinTicketErrorCode } from "../protocolCodes.js";

/** A refused request. The status says how bad, the code says why. */
export interface HttpRefusal<C extends string> {
  ok: false;
  code: C;
}

/** What the HTTP server answers any route with: no such route, a body too large or not JSON, a failure. */
export type HttpServerErrorCode = "NOT_FOUND" | "PAYLOAD_TOO_LARGE" | "INVALID_JSON" | "INTERNAL_ERROR";

/** A request body as the gateway reads it: the declared fields, each still to be checked, and nothing else. */
export type UntrustedBody<T> = { [K in keyof T]?: unknown };

/** `GET /health` and `GET /api/health`. */
export interface HealthResponse {
  status: "ok";
  version: string;
}

export interface PublicServer {
  id: string;
  name: string;
}

export interface PublicRelay {
  id: string;
  name: string;
}

/** `GET /api/public-config`, what the join page shows before anybody signs in. */
export interface PublicConfig {
  version: string;
  initialized: boolean;
  siteName: string;
  /** Every language, with the default text where the administrator stored none. */
  welcomeTexts: Record<string, string>;
  privacyNoticeUrl: string;
  accessMode: "fixed" | "open";
  /** Names only, the addresses stay with the administrator. */
  servers: PublicServer[];
  visitorNumber?: number;
  visitorTotal?: number;
  accelerationAvailable: boolean;
  accelerationRelays: PublicRelay[];
}

/** The server a visitor asks for: a configured one by id, or a typed address, which only open access takes. */
export interface ServerChoice {
  serverId?: string;
  target?: string;
}

/** `POST /api/join-ticket`. */
export interface JoinTicketRequest extends ServerChoice {
  nickname: string;
  channel?: string;
  serverPassword?: string;
  invite?: string;
  identity?: string;
  rememberIdentity?: true;
  accelerated?: true;
  accelerationRelayId?: string;
}

/** The ticket opens `/ws/voice` once, within 30 seconds. */
export type JoinTicketResponse = { ok: true; ticket: string } | HttpRefusal<JoinTicketErrorCode>;

/** Refusals of every identity route, before it reads the body. */
export type IdentityAdmissionCode = "ORIGIN_REJECTED" | "NOT_INITIALIZED" | "RATE_LIMITED";

/** `POST /api/identity` mints an identity, at the policy's default level when none is asked for. */
export interface IdentityMintRequest {
  level?: number;
}

/** A refused mint, before its event stream starts. */
export type IdentityMintRefusal = HttpRefusal<IdentityAdmissionCode | "INVALID_LEVEL" | "LEVEL_TOO_HIGH" | "MINT_BUSY">;

/** The server-sent events of a mint, in order: `position` while it waits, `minting`, then `identity` or `error`. */
export type IdentityMintEvent =
  | { event: "position"; data: { ahead: number } }
  | { event: "minting"; data: { level: number } }
  | { event: "identity"; data: { identity: string; level: number; publicKey: string } }
  | { event: "error"; data: { code: "MINT_BUSY" | "MINT_FAILED" } };

/** `POST /api/identity/validate`. */
export interface IdentityValidateRequest {
  identity: string;
}

/** The public key is what the browser hashes when it raises the level itself. */
export type IdentityValidateResponse =
  { ok: true; level: number; publicKey: string } | HttpRefusal<IdentityAdmissionCode | "INVALID_IDENTITY">;

/** `POST /api/identity/status`: whether the identity is live on that server in another page. */
export interface IdentityStatusRequest extends ServerChoice {
  identity: string;
}

export type IdentityStatusResponse = { ok: true; inUse: boolean } | HttpRefusal<IdentityAdmissionCode | "INVALID_IDENTITY">;
