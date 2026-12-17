// D1 access helpers shared by the Cloudflare Worker and the Next.js app.
// NOTE: bundled by both runtimes — no `next/*` imports, no `@/` alias.

import type { DbEnv } from '../types/db'

/**
 * The same statements as `init.sql`. Applied idempotently at runtime so that
 * existing deployments pick up the admin tables without a manual migration.
 */
export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS uptimeflare (
     key VARCHAR(255) PRIMARY KEY,
     value BLOB NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS monitors (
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
   )`,
  `CREATE INDEX IF NOT EXISTS idx_monitors_group ON monitors (group_key, sort_order)`,
  `CREATE TABLE IF NOT EXISTS settings (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL,
     updated_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS incidents (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     monitor_id TEXT,
     source TEXT NOT NULL DEFAULT 'manual',
     title TEXT NOT NULL,
     body TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL DEFAULT 'INVESTIGATING',
     started_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL,
     resolved_at INTEGER
   )`,
  `CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents (status, started_at)`,
  `CREATE INDEX IF NOT EXISTS idx_incidents_monitor ON incidents (monitor_id, status)`,
  `CREATE TABLE IF NOT EXISTS maintenances (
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
   )`,
  `CREATE INDEX IF NOT EXISTS idx_maintenances_time ON maintenances (start, end)`,
  `CREATE TABLE IF NOT EXISTS admin_users (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     username TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL,
     role TEXT NOT NULL DEFAULT 'admin',
     disabled INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     last_login_at INTEGER
   )`,
  `CREATE TABLE IF NOT EXISTS admin_sessions (
     token TEXT PRIMARY KEY,
     user_id INTEGER NOT NULL,
     created_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_expires ON admin_sessions (expires_at)`,
  `CREATE TABLE IF NOT EXISTS audit_log (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     username TEXT,
     action TEXT NOT NULL,
     target TEXT,
     detail TEXT,
     ip TEXT,
     created_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log (created_at)`,
]

let schemaPromise: Promise<void> | null = null

/** Every table + index created by SCHEMA_STATEMENTS, used by the existence probe. */
const REQUIRED_RELATIONS = [
  'uptimeflare',
  'monitors',
  'settings',
  'incidents',
  'maintenances',
  'admin_users',
  'admin_sessions',
  'audit_log',
  'idx_monitors_group',
  'idx_incidents_status',
  'idx_incidents_monitor',
  'idx_maintenances_time',
  'idx_sessions_expires',
  'idx_audit_created',
]

/**
 * Create all tables if they do not exist yet. Safe to call on every request:
 * after the first successful run within an isolate it resolves immediately.
 *
 * On a warm database this only runs a single read from sqlite_master instead of
 * replaying every DDL statement. The DDL are writes, and a misbehaving page
 * function that writes to D1 on each request can collide with the Worker that
 * is writing the monitor state at the same time.
 */
export async function ensureSchema(env: DbEnv): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      let missing = true
      try {
        const placeholders = REQUIRED_RELATIONS.map(() => '?').join(', ')
        const { results } = await env.UPTIMEFLARE_D1.prepare(
          `SELECT name FROM sqlite_master WHERE type IN ('table', 'index') AND name IN (${placeholders})`
        )
          .bind(...REQUIRED_RELATIONS)
          .all()
        missing = (results?.length ?? 0) < REQUIRED_RELATIONS.length
      } catch {
        // sqlite_master unavailable or query failed: fall back to running the DDL.
        missing = true
      }
      if (!missing) return

      for (const stmt of SCHEMA_STATEMENTS) {
        await env.UPTIMEFLARE_D1.prepare(stmt).run()
      }
    })().catch((err) => {
      // Do not cache a failed attempt, otherwise the isolate stays broken.
      schemaPromise = null
      throw err
    })
  }
  return schemaPromise
}

export function nowSec(): number {
  return Math.round(Date.now() / 1000)
}

/** Parse a JSON column, returning `fallback` on null/invalid input. */
export function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined || raw === '') return fallback
  if (typeof raw !== 'string') return raw as T
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function toBool(value: unknown): boolean {
  return value === 1 || value === true || value === '1'
}

export function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function toNullableString(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const s = String(value)
  return s === '' ? null : s
}

/** Newline separated `key: value` text (used by the monitor editor) -> object. */
export function parseHeaderText(text: string | null | undefined): Record<string, string> | null {
  if (!text) return null
  const out: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const idx = trimmed.indexOf(':')
    if (idx <= 0) continue
    out[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim()
  }
  return Object.keys(out).length > 0 ? out : null
}

export function formatHeaderText(
  headers: Record<string, string | number> | null | undefined
): string {
  if (!headers) return ''
  return Object.entries(headers)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n')
}
