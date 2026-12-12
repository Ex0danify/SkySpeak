/** The code of a request the gateway never answered. */
export const GATEWAY_UNREACHABLE = "GATEWAY_UNREACHABLE";

export interface ApiError extends Error {
  code?: string;
}

function unreachable(): ApiError {
  const error = new Error(GATEWAY_UNREACHABLE) as ApiError;
  error.code = GATEWAY_UNREACHABLE;
  return error;
}

async function request(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw unreachable();
  }
}

export interface AdminApiOptions {
  /** Read at call time: the token changes on login/logout. */
  getCsrfToken: () => string;
  /** Called when a response is 401, before the error is thrown. */
  onUnauthorized: () => void;
}

/** JSON fetch helpers for `/api/admin/*`. A non-2xx response throws an `ApiError` whose `code` is
 *  the server's `code` field (or `REQUEST_FAILED`). */
export function createAdminApi(options: AdminApiOptions) {
  /** A proxy answers for a gateway that is down, with a status of its own and no code. */
  const GATEWAY_DOWN_STATUSES = new Set([502, 503, 504]);

  async function parseResponse(response: Response) {
    const value = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (!value.code && GATEWAY_DOWN_STATUSES.has(response.status)) throw unreachable();
      const error = new Error(String(value.code || response.statusText)) as ApiError;
      error.code = String(value.code || "REQUEST_FAILED");
      if (response.status === 401) options.onUnauthorized();
      throw error;
    }
    return value;
  }

  /** `T` is the body the route declares in `@protocol/http`. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the default goes once every admin call names its body
  async function getJson<T = any>(url: string): Promise<T> {
    const response = await request(url, { headers: { accept: "application/json" } });
    return parseResponse(response);
  }

  /** `T` is the success body the route declares in `@protocol/http`, a refusal throws. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the default goes once every admin call names its body
  async function sendJson<T = any>(url: string, method: string, body: unknown, authenticated = true): Promise<T> {
    const csrfToken = options.getCsrfToken();
    const response = await request(url, {
      method,
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...(authenticated && csrfToken ? { "x-csrf-token": csrfToken } : {}),
      },
      body: JSON.stringify(body),
    });
    return parseResponse(response);
  }

  return { getJson, sendJson };
}
