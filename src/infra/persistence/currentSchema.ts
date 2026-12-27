import type { DatabaseSync } from "node:sqlite";

// The current layout of every table. Upgrade steps that change a table change it here too. The SQL keeps its indentation
// because SQLite stores CREATE statements verbatim.
const CURRENT_TABLES = `
          CREATE TABLE metadata (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
          );
          CREATE TABLE admin_credentials (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            credential_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE TABLE settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            site_name TEXT NOT NULL,
            access_mode TEXT NOT NULL CHECK (access_mode IN ('fixed', 'open')),
            webrtc_enabled INTEGER NOT NULL DEFAULT 0 CHECK (webrtc_enabled IN (0, 1)),
            webrtc_udp_start INTEGER NOT NULL DEFAULT 40000 CHECK (webrtc_udp_start BETWEEN 1 AND 65535),
            webrtc_udp_end INTEGER NOT NULL DEFAULT 40099 CHECK (webrtc_udp_end BETWEEN 1 AND 65535),
            identity_mint_max_level INTEGER NOT NULL DEFAULT 8 CHECK (identity_mint_max_level BETWEEN 1 AND 24),
            identity_mint_concurrency INTEGER NOT NULL DEFAULT 2 CHECK (identity_mint_concurrency BETWEEN 1 AND 8),
            identity_mint_queue_depth INTEGER NOT NULL DEFAULT 20 CHECK (identity_mint_queue_depth BETWEEN 0 AND 100),
            event_log_retention_days INTEGER NOT NULL DEFAULT 90 CHECK (event_log_retention_days BETWEEN 1 AND 365),
            event_log_max_rows INTEGER NOT NULL DEFAULT 5000 CHECK (event_log_max_rows BETWEEN 100 AND 50000),
            connection_retention_days INTEGER NOT NULL DEFAULT 30 CHECK (connection_retention_days BETWEEN 1 AND 365),
            connection_max_rows INTEGER NOT NULL DEFAULT 10000 CHECK (connection_max_rows BETWEEN 100 AND 100000),
            privacy_notice_url TEXT NOT NULL DEFAULT '',
            log_retention_days INTEGER NOT NULL DEFAULT 30 CHECK (log_retention_days BETWEEN 1 AND 365),
            link_preview_image_kib INTEGER NOT NULL DEFAULT 1024 CHECK (link_preview_image_kib BETWEEN 64 AND 4096),
            link_preview_click_image_kib INTEGER NOT NULL DEFAULT 8192 CHECK (link_preview_click_image_kib BETWEEN 1024 AND 32768),
            link_preview_svg_kib INTEGER NOT NULL DEFAULT 128 CHECK (link_preview_svg_kib BETWEEN 16 AND 1024),
            link_preview_cache_kib INTEGER NOT NULL DEFAULT 32768 CHECK (link_preview_cache_kib BETWEEN 4096 AND 262144),
            updated_at TEXT NOT NULL
          );
          CREATE TABLE welcome_texts (
            language TEXT PRIMARY KEY,
            text TEXT NOT NULL
          );
          CREATE TABLE ts_servers (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            host TEXT NOT NULL,
            port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
            password_encrypted TEXT,
            position INTEGER NOT NULL,
            last_test_at TEXT,
            last_test_latency_ms INTEGER,
            last_test_error TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE TABLE audit_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'system' CHECK (category IN ('auth', 'config', 'invites', 'availability', 'sessions', 'system')),
            severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'error')),
            details_json TEXT NOT NULL,
            created_at TEXT NOT NULL
          );
          CREATE TABLE managed_invites (
            id TEXT PRIMARY KEY,
            server_id TEXT NOT NULL,
            token_hash TEXT NOT NULL UNIQUE,
            target_host TEXT NOT NULL,
            target_port INTEGER NOT NULL CHECK (target_port BETWEEN 1 AND 65535),
            server_password_encrypted TEXT,
            channel TEXT NOT NULL DEFAULT '',
            expires_at TEXT NOT NULL,
            max_uses INTEGER NOT NULL CHECK (max_uses >= 0),
            use_count INTEGER NOT NULL DEFAULT 0 CHECK (use_count >= 0),
            created_at TEXT NOT NULL,
            revoked_at TEXT
          );
          CREATE INDEX managed_invites_token_idx ON managed_invites(token_hash);
          CREATE INDEX managed_invites_expiry_idx ON managed_invites(expires_at);
          CREATE TABLE relay_nodes (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
            host TEXT NOT NULL,
            port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
            token_encrypted TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX relay_nodes_enabled_idx ON relay_nodes(enabled);
          CREATE TABLE connection_records (
            id TEXT PRIMARY KEY,
            nickname TEXT NOT NULL,
            client_ip TEXT NOT NULL,
            target TEXT NOT NULL,
            relay_name TEXT,
            relay_target TEXT,
            started_at TEXT NOT NULL,
            connected_at TEXT,
            disconnected_at TEXT,
            duration_seconds INTEGER,
            status TEXT NOT NULL CHECK (status IN ('connecting', 'active', 'disconnected', 'failed')),
            reason TEXT,
            failure_detail TEXT,
            audio_json TEXT,
            user_agent TEXT
          );
          CREATE INDEX connection_records_started_idx ON connection_records(started_at);
        `;

/** The tables and the first rows of a new database file. */
export function createCurrentSchema(database: DatabaseSync): void {
  database.exec(CURRENT_TABLES);
  const now = new Date().toISOString();
  database.prepare("INSERT INTO settings (id, site_name, access_mode, updated_at) VALUES (1, 'SkySpeak', 'fixed', ?)").run(now);
  database
    .prepare(
      `INSERT INTO ts_servers (id, name, host, port, password_encrypted, position, created_at, updated_at)
           VALUES ('server-default', 'SkySpeak', '127.0.0.1', 9987, NULL, 0, ?, ?)`,
    )
    .run(now, now);
}
