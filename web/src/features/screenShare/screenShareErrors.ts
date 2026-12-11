import { SCREEN_SHARE_ERROR_CODES } from "@protocol";
import { text, type LocalizedText } from "@/shared/i18n/localizedText";
import { errorKey, safeClientErrorDetail } from "@/features/session";

/** Each has an `err_<CODE>` text. */
const KNOWN_CODES: ReadonlySet<string> = new Set<string>(SCREEN_SHARE_ERROR_CODES);

/** The two codes that may carry the TeamSpeak error text as `params.detail`. */
const DETAIL_KEYS: Record<string, "screenShareSignalFailedDetail" | "screenShareJoinFailedDetail"> = {
  SCREEN_SHARE_SIGNAL_FAILED: "screenShareSignalFailedDetail",
  SCREEN_SHARE_JOIN_FAILED: "screenShareJoinFailedDetail",
};

/** What a `screenShareError` frame shows: the text of its code, never the gateway's `message`. */
export function screenShareErrorMessage(code: string, params?: Record<string, unknown>): LocalizedText {
  if (!KNOWN_CODES.has(code)) return text("screenShareOperationFailed");
  const detail = safeClientErrorDetail(params?.detail);
  if (detail && DETAIL_KEYS[code]) return text(DETAIL_KEYS[code], { detail });
  return text(errorKey(code));
}
