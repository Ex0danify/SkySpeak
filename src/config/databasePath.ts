import path from "node:path";

/** The one place that names the database file, so the gateway and the reset command open the same one. */
export function databasePath(dataDir: string): string {
  return path.join(dataDir, "gateway.db");
}
