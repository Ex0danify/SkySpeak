import { createHash } from "node:crypto";

/** Passwords go out as `base64(sha1(password))`, an empty one stays empty. */
export function hashPassword(password: string): string {
  return password === "" ? "" : createHash("sha1").update(password).digest("base64");
}
