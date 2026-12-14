-- UptimeFlare D1 schema (admin-managed configuration)
-- Kept in sync with `lib/db.ts` SCHEMA_STATEMENTS, which applies the same
-- statements idempotently at runtime. Both must be updated together.

-- Legacy state table (monitor state blob). Kept for backward compatibility.
CREATE TABLE IF NOT EXISTS uptimeflare (
    key VARCHAR(255) PRIMARY KEY,
    value BLOB NOT NULL
);

-- Monitors are now managed from the admin UI instead of uptime.config.ts
CREATE TABLE IF NOT EXISTS monitors (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT 'GET',
    target TEXT NOT NULL,
    tooltip TEXT,
    status_page_link TEXT,
    hide_latency_chart INTEGER NOT NULL DEFAULT 0,
    expected_codes TEXT,
    timeout INTEGER,
    headers TEXT,
    body TEXT,
    response_keyword TEXT,
    response_forbidden_keyword TEXT,
    check_proxy TEXT,
    check_proxy_fallback INTEGER,
    group_key TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_monitors_group ON monitors (group_key, sort_order);

-- Generic key/value settings: page, groups, notification, security, worker
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

-- Incidents shown on the status page (Instatus-like lifecycle)
CREATE TABLE IF NOT EXISTS incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    monitor_id TEXT,
    source TEXT NOT NULL DEFAULT 'manual',
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'INVESTIGATING',
    started_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    resolved_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents (status, started_at);
CREATE INDEX IF NOT EXISTS idx_incidents_monitor ON incidents (monitor_id, status);

-- Scheduled maintenances
CREATE TABLE IF NOT EXISTS maintenances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    monitor_ids TEXT,
    start INTEGER NOT NULL,
    end INTEGER,
    color TEXT,
    status TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_maintenances_time ON maintenances (start, end);

-- Admin accounts
CREATE TABLE IF NOT EXISTS admin_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    disabled INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    last_login_at INTEGER
);

-- Admin sessions
CREATE TABLE IF NOT EXISTS admin_sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_expires ON admin_sessions (expires_at);

-- Audit log for admin actions
CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT,
    action TEXT NOT NULL,
    target TEXT,
    detail TEXT,
    ip TEXT,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log (created_at);
