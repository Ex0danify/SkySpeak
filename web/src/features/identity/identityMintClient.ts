import type {
  IdentityMintEvent,
  IdentityMintRefusal,
  IdentityMintRequest,
  IdentityStatusRequest,
  IdentityStatusResponse,
  IdentityValidateRequest,
  IdentityValidateResponse,
  ServerChoice,
} from "@protocol/http";

const MINT_URL = "/api/identity";
const VALIDATE_URL = "/api/identity/validate";
const STATUS_URL = "/api/identity/status";

/** A gateway identity endpoint rejected the request; `code` is the server's error code. */
export class IdentityMintError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "IdentityMintError";
  }
}

export interface MintOptions {
  /** Requested security level; omitted lets the gateway pick its default. */
  level?: number;
  signal?: AbortSignal;
  /** Live queue position while waiting for a worker slot. */
  onPosition?: (ahead: number) => void;
  /** Minting has started on a worker. */
  onMinting?: (level: number) => void;
}

export interface MintResult {
  identity: string;
  level: number;
  publicKey: string;
}

async function errorCode(response: Response): Promise<string> {
  try {
    // A proxy in front of a gateway that is down answers with a body of its own.
    const body = (await response.json()) as Partial<IdentityMintRefusal>;
    if (body.code) return body.code;
  } catch {
    // A non-JSON body leaves only the generic code.
  }
  return "MINT_FAILED";
}

/** Streams a mint from `POST /api/identity`, relaying queue position and minting start to the caller.
 *  Resolves with the identity material, or throws `IdentityMintError` with the gateway's code. */
export async function mintIdentity({ level, signal, onPosition, onMinting }: MintOptions = {}): Promise<MintResult> {
  const response = await fetch(MINT_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "text/event-stream" },
    body: JSON.stringify((typeof level === "number" ? { level } : {}) satisfies IdentityMintRequest),
    cache: "no-store",
    signal,
  });
  // Rejections before the stream commits (origin, rate limit, level, busy) arrive as a JSON error.
  if (!response.ok || !response.body) throw new IdentityMintError(await errorCode(response));

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: MintResult | undefined;

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let split: number;
    while ((split = buffer.indexOf("\n\n")) >= 0) {
      const frame = buffer.slice(0, split);
      buffer = buffer.slice(split + 2);
      const message = {
        event: /^event: (.+)$/m.exec(frame)?.[1],
        data: JSON.parse(/^data: (.+)$/m.exec(frame)?.[1] ?? "null"),
      } as IdentityMintEvent;
      if (message.event === "position") onPosition?.(message.data.ahead);
      else if (message.event === "minting") onMinting?.(message.data.level);
      else if (message.event === "identity") result = message.data;
      else if (message.event === "error") throw new IdentityMintError(message.data.code);
    }
  }

  if (!result) throw new IdentityMintError("MINT_FAILED");
  return result;
}

export interface IdentityInfo {
  level: number;
  /** The public key in TeamSpeak's form, which the level search hashes. */
  publicKey: string;
}

/** Validates identity material via `POST /api/identity/validate`, returning its security level and public key.
 *  Throws `IdentityMintError("INVALID_IDENTITY")` when the gateway rejects it. */
export async function validateIdentity(material: string, signal?: AbortSignal): Promise<IdentityInfo> {
  const response = await fetch(VALIDATE_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ identity: material } satisfies IdentityValidateRequest),
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new IdentityMintError(await errorCode(response));
  const { level, publicKey } = (await response.json()) as Extract<IdentityValidateResponse, { ok: true }>;
  return { level, publicKey };
}

function serverChoice(serverId: string, target: string): ServerChoice {
  if (serverId) return { serverId };
  return target ? { target } : {};
}

/** Best-effort check of whether `material` is already live on the server in another page, via
 *  `POST /api/identity/status`. The server is a configured one by `serverId`, else a typed `target`.
 *  Returns false on any failure so the hint never blocks a connection. */
export async function checkIdentityStatus(material: string, target: string, signal?: AbortSignal, serverId = ""): Promise<boolean> {
  try {
    const response = await fetch(STATUS_URL, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ identity: material, ...serverChoice(serverId, target) } satisfies IdentityStatusRequest),
      cache: "no-store",
      signal,
    });
    if (!response.ok) return false;
    return ((await response.json()) as Extract<IdentityStatusResponse, { ok: true }>).inUse;
  } catch {
    return false;
  }
}
