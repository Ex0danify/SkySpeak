import { DEFAULT_WELCOME_TEXTS, MAX_WELCOME_LANGUAGES, TEXT_LIMITS } from "../../protocol/http/index.js";
import { AdminInputError } from "./adminErrors.js";

/** Text for every built-in language (admin value, else default) plus any other language the admin stored. An empty value never shows a blank welcome. */
export function resolveWelcomeTexts(values: Record<string, string>): Record<string, string> {
  const resolved: Record<string, string> = { ...DEFAULT_WELCOME_TEXTS };
  for (const [language, text] of Object.entries(values)) {
    if (text.trim()) resolved[language] = text.trim();
  }
  return resolved;
}

/** The stored texts with the request's changes, an empty text clears its language. */
export function mergeWelcomeTexts(current: Record<string, string>, input: Record<string, string> | undefined): Record<string, string> {
  const merged = { ...current };
  for (const [language, text] of Object.entries(input ?? {})) {
    const trimmed = text.trim();
    if (trimmed) merged[language] = trimmed;
    else delete merged[language];
  }
  if (Object.keys(merged).length > MAX_WELCOME_LANGUAGES) {
    throw new AdminInputError("INVALID_WELCOME_TEXT", `Welcome texts cannot cover more than ${MAX_WELCOME_LANGUAGES} languages`);
  }
  return merged;
}

export function normalizePrivacyNoticeUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const invalid = () => new AdminInputError("INVALID_PRIVACY_NOTICE_URL", "The privacy notice must be an http or https address");
  if (trimmed.length > TEXT_LIMITS.privacyNoticeUrl) throw invalid();
  try {
    const url = new URL(trimmed);
    // A link in front of every guest, so no scheme that runs script and no login in the address.
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) throw invalid();
  } catch (error: unknown) {
    throw error instanceof AdminInputError ? error : invalid();
  }
  return trimmed;
}
