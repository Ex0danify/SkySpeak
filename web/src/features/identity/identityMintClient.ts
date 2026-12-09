const MINT_URL = "/api/identity";
const UPGRADE_URL = "/api/identity/upgrade";
const VALIDATE_URL = "/api/identity/validate";
const STATUS_URL = "/api/identity/status";

/** A gateway identity endpoint rejected the request; `code` is the server's error code. */
export class IdentityMintError extends Error {
  /** `maxLevel` is the gateway limit, sent along with `LEVEL_TOO_HIGH`. */
  constructor(
    readonly code: string,
    readonly maxLevel?: number,
  ) {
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
}

async function rejection(response: Response): Promise<IdentityMintError> {
  try {
    const body = (await response.json()) as { code?: unknown; maxLevel?: unknown };
    if (typeof body.code === "string")
      return new IdentityMintError(body.code, typeof body.maxLevel === "number" ? body.maxLevel : undefined);
  } catch {
    // A non-JSON body leaves only the generic code.
  }
  return new IdentityMintError("MINT_FAILED");
}

/** Streams a mint from `POST /api/identity`, relaying queue position and minting start to the caller.
 *  Resolves with the identity material, or throws `IdentityMintError` with the gateway's code. */
export function mintIdentity({ level, ...options }: MintOptions = {}): Promise<MintResult> {
  return streamSearch(MINT_URL, typeof level === "number" ? { level } : {}, options);
}

/** Raises `identity` to `level` via `POST /api/identity/upgrade`. The key stays, so the result keeps its UID. */
export function upgradeIdentity(identity: string, level: number, options: Omit<MintOptions, "level"> = {}): Promise<MintResult> {
  return streamSearch(UPGRADE_URL, { identity, level }, options);
}

async function streamSearch(
  url: string,
  payload: Record<string, unknown>,
  { signal, onPosition, onMinting }: Omit<MintOptions, "level">,
): Promise<MintResult> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "text/event-stream" },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal,
  });
  // Rejections before the stream commits (origin, rate limit, level, busy) arrive as a JSON error.
  if (!response.ok || !response.body) throw await rejection(response);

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
      const event = /^event: (.+)$/m.exec(frame)?.[1];
      const data = JSON.parse(/^data: (.+)$/m.exec(frame)?.[1] ?? "null") as Record<string, unknown>;
      if (event === "position") onPosition?.(data.ahead as number);
      else if (event === "minting") onMinting?.(data.level as number);
      else if (event === "identity") result = { identity: data.identity as string, level: data.level as number };
      else if (event === "error") throw new IdentityMintError((data.code as string) ?? "MINT_FAILED");
    }
  }

  if (!result) throw new IdentityMintError("MINT_FAILED");
  return result;
}

/** Validates identity material via `POST /api/identity/validate`, returning its security level.
 *  Throws `IdentityMintError("INVALID_IDENTITY")` when the gateway rejects it. */
export async function validateIdentity(material: string, signal?: AbortSignal): Promise<number> {
  const response = await fetch(VALIDATE_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ identity: material }),
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw await rejection(response);
  const body = (await response.json()) as { level?: unknown };
  return typeof body.level === "number" ? body.level : 0;
}

/** Best-effort check of whether `material` is already live on the server in another page, via
 *  `POST /api/identity/status`. The server is a configured one by `serverId`, else a typed `target`.
 *  Returns false on any failure so the hint never blocks a connection. */
export async function checkIdentityStatus(material: string, target: string, signal?: AbortSignal, serverId = ""): Promise<boolean> {
  try {
    const response = await fetch(STATUS_URL, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(serverId ? { identity: material, serverId } : target ? { identity: material, target } : { identity: material }),
      cache: "no-store",
      signal,
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { inUse?: unknown };
    return body.inUse === true;
  } catch {
    return false;
  }
}
