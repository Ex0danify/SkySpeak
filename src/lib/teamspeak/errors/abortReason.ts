/** The reason of an aborted signal as an Error, since `abort()` accepts any value. */
export function abortReason(signal: AbortSignal | undefined): Error {
  return signal?.reason instanceof Error ? signal.reason : new Error("aborted");
}
