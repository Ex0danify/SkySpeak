import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { useDatabaseFixture } from "../../../test/support/database.js";
import { createSchema10Database } from "../../../test/support/schema10Database.js";
import { SETTING_LIMITS } from "../../protocol/http/index.js";

const fx = useDatabaseFixture();

type Setting = keyof typeof SETTING_LIMITS;

const COLUMNS: Record<Setting, string> = {
  webRtcUdpStart: "webrtc_udp_start",
  webRtcUdpEnd: "webrtc_udp_end",
  identityMintMaxLevel: "identity_mint_max_level",
  identityMintConcurrency: "identity_mint_concurrency",
  identityMintQueueDepth: "identity_mint_queue_depth",
  eventLogRetentionDays: "event_log_retention_days",
  eventLogMaxRows: "event_log_max_rows",
  connectionRetentionDays: "connection_retention_days",
  connectionMaxRows: "connection_max_rows",
  logRetentionDays: "log_retention_days",
  linkPreviewImageKib: "link_preview_image_kib",
  linkPreviewClickImageKib: "link_preview_click_image_kib",
  linkPreviewSvgKib: "link_preview_svg_kib",
  linkPreviewCacheKib: "link_preview_cache_kib",
};

/** The database takes any port, the gateway only the unprivileged ones. */
const WIDER_IN_DATABASE: readonly Setting[] = ["webRtcUdpStart", "webRtcUdpEnd"];

/** The default and the CHECK range of every settings column, as the schema on disk states them. */
function readColumns(file: string): Record<Setting, { min: number; max: number; default: number }> {
  const raw = new DatabaseSync(file);
  try {
    const { sql } = raw.prepare("SELECT sql FROM sqlite_master WHERE name = 'settings'").get() as { sql: string };
    const defaults = raw.prepare("PRAGMA table_info(settings)").all() as Array<{ name: string; dflt_value: string | null }>;
    const read = ([setting, column]: [string, string]) => {
      const range = new RegExp(`CHECK \\(${column} BETWEEN (\\d+) AND (\\d+)\\)`).exec(sql);
      const fallback = defaults.find((entry) => entry.name === column)?.dflt_value;
      return [setting, { min: Number(range?.[1]), max: Number(range?.[2]), default: Number(fallback) }];
    };
    return Object.fromEntries(Object.entries(COLUMNS).map(read)) as ReturnType<typeof readColumns>;
  } finally {
    raw.close();
  }
}

function expectSharedLimits(file: string): void {
  const columns = readColumns(file);
  for (const [name, limit] of Object.entries(SETTING_LIMITS)) {
    const column = columns[name as Setting];
    expect(column.default, name).toBe(limit.default);
    if (WIDER_IN_DATABASE.includes(name as Setting)) {
      expect(column.min, name).toBeLessThanOrEqual(limit.min);
      expect(column.max, name).toBeGreaterThanOrEqual(limit.max);
    } else {
      expect({ min: column.min, max: column.max }, name).toEqual({ min: limit.min, max: limit.max });
    }
  }
}

describe("settings columns and the shared limits", () => {
  it("agree in a fresh database", () => {
    fx.open().close();
    expectSharedLimits(fx.path);
  });

  it("agree in an upgraded database", () => {
    const file = join(fx.dir, "v10", "gateway.db");
    createSchema10Database(file);
    fx.open(file).close();
    expectSharedLimits(file);
  });
});
