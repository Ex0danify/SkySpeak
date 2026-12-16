import type { CommandRequest } from "../../src/lib/teamspeak/command/commandTracker.js";
import type { CommandValue } from "../../src/lib/teamspeak/wire/commandText.js";

/** Sends a command with more rights than the witness has, whichever way the server allows it. */
export type Administrator = (request: CommandRequest) => Promise<unknown>;

/** The parameters of a request as WebQuery takes them in its JSON body. */
export function queryParams(params: CommandRequest["params"] = {}): Record<string, string | number> {
  const entries = Array.isArray(params) ? (params as ReadonlyArray<readonly [string, CommandValue]>) : Object.entries(params);
  const body: Record<string, string | number> = {};
  for (const [key, value] of entries) {
    if (value === undefined || value === null) continue;
    if (typeof value === "boolean") body[key] = Number(value);
    else body[key] = typeof value === "bigint" ? value.toString() : value;
  }
  return body;
}
