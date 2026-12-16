/** True when the request's `Origin` header names the same host as its `Host` header. */
export function isSameOrigin(request: { headers: { origin?: string; host?: string } }): boolean {
  const { origin, host } = request.headers;
  try {
    return Boolean(origin && host && new URL(origin).host === host);
  } catch {
    return false;
  }
}
