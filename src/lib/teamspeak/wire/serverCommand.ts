import type { CommandRow } from "./commandRows.js";

/** A notification or another named command from the server, everything that is not an answer. */
export interface ServerCommand {
  name: string;
  flags: readonly string[];
  rows: readonly CommandRow[];
  /** Came on the CommandLow channel. */
  low: boolean;
}
