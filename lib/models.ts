// CRUD helpers for the admin-managed tables.
// NOTE: bundled by both the Cloudflare Worker and the Next.js app.

import type { MonitorTarget } from '../types/config'
import {
  DEFAULT_GROUPS,
  DEFAULT_NOTIFICATION_SETTINGS,
  DEFAULT_PAGE_SETTINGS,
  DEFAULT_SECURITY_SETTINGS,
  DEFAULT_WORKER_SETTINGS,
  type AdminUserRow,
  type DbEnv,
  type GroupDef,
  type IncidentInput,
  type IncidentRow,
  type IncidentStatus,
  type MaintenanceInput,
  type MaintenanceRow,
  type MaintenanceStatus,
  type MonitorInput,
  type MonitorRow,
  type NotificationSettings,
  type PageSettings,
  type PublicAdminUser,
  type SecuritySettings,
  type WorkerSettings,
} from '../types/db'
import { ensureSchema, nowSec, parseJson, toBool, toNullableNumber, toNullableString } from './db'

export const SETTING_KEYS = {
  page: 'page',
  groups: 'groups',
  notification: 'notification',
  security: 'security',
  worker: 'worker',
} as const

// ---------------------------------------------------------------------------
// Monitors
// ---------------------------------------------------------------------------

function mapMonitorRow(row: any): MonitorRow {
  return {
    id: row.id,
    name: row.name,
    method: row.method,
    target: row.target,
    tooltip: toNullableString(row.tooltip),
    statusPageLink: toNullableString(row.status_page_link),
    hideLatencyChart: toBool(row.hide_latency_chart),
    expectedCodes: parseJson<number[] | null>(row.expected_codes, null),
    timeout: toNullableNumber(row.timeout),
    headers: parseJson<Record<string, string | number> | null>(row.headers, null),
    body: toNullableString(row.body),
    responseKeyword: toNullableString(row.response_keyword),
    responseForbiddenKeyword: toNullableString(row.response_forbidden_keyword),
    checkProxy: toNullableString(row.check_proxy),
    checkProxyFallback:
      row.check_proxy_fallback === null || row.check_proxy_fallback === undefined
        ? null
        : toBool(row.check_proxy_fallback),
    groupKey: toNullableString(row.group_key),
    sortOrder: Number(row.sort_order ?? 0),
    enabled: toBool(row.enabled),
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  }
}

/** Convert a stored monitor into the shape the checker and status page expect. */
export function monitorRowToTarget(row: MonitorRow): MonitorTarget {
  return {
    id: row.id,
    name: row.name,
    method: row.method,
    target: row.target,
    ...(row.tooltip ? { tooltip: row.tooltip } : {}),
    ...(row.statusPageLink ? { statusPageLink: row.statusPageLink } : {}),
    ...(row.hideLatencyChart ? { hideLatencyChart: true } : {}),
    ...(row.expectedCodes ? { expectedCodes: row.expectedCodes } : {}),
    ...(row.timeout ? { timeout: row.timeout } : {}),
    ...(row.headers ? { headers: row.headers } : {}),
    ...(row.body ? { body: row.body } : {}),
    ...(row.responseKeyword ? { responseKeyword: row.responseKeyword } : {}),
    ...(row.responseForbiddenKeyword
      ? { responseForbiddenKeyword: row.responseForbiddenKeyword }
      : {}),
    ...(row.checkProxy ? { checkProxy: row.checkProxy } : {}),
    ...(row.checkProxyFallback === null || row.checkProxyFallback === undefined
      ? {}
      : { checkProxyFallback: row.checkProxyFallback }),
  }
}

export async function listMonitors(
  env: DbEnv,
  opts: { onlyEnabled?: boolean } = {}
): Promise<MonitorRow[]> {
  await ensureSchema(env)
  const sql = opts.onlyEnabled
    ? 'SELECT * FROM monitors WHERE enabled = 1 ORDER BY sort_order ASC, name ASC'
    : 'SELECT * FROM monitors ORDER BY sort_order ASC, name ASC'
  const { results } = await env.UPTIMEFLARE_D1.prepare(sql).all()
  return (results || []).map(mapMonitorRow)
}

export async function getMonitor(env: DbEnv, id: string): Promise<MonitorRow | null> {
  await ensureSchema(env)
  const row = await env.UPTIMEFLARE_D1.prepare('SELECT * FROM monitors WHERE id = ?')
    .bind(id)
    .first()
  return row ? mapMonitorRow(row) : null
}

function slugifyId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return `${base || 'monitor'}_${Math.random().toString(36).slice(2, 8)}`
}

export async function saveMonitor(env: DbEnv, input: MonitorInput): Promise<MonitorRow> {
  await ensureSchema(env)
  const now = nowSec()
  const id = input.id && input.id.trim() !== '' ? input.id.trim() : slugifyId(input.name)
  const existing = await getMonitor(env, id)

  const expectedCodes =
    input.expectedCodes && input.expectedCodes.length > 0 ? JSON.stringify(input.expectedCodes) : null
  const headers = input.headers && Object.keys(input.headers).length > 0 ? JSON.stringify(input.headers) : null

  const values = [
    id,
    input.name,
    (input.method || 'GET').toUpperCase(),
    input.target,
    input.tooltip ?? null,
    input.statusPageLink ?? null,
    input.hideLatencyChart ? 1 : 0,
    expectedCodes,
    input.timeout ?? null,
    headers,
    input.body ?? null,
    input.responseKeyword ?? null,
    input.responseForbiddenKeyword ?? null,
    input.checkProxy ?? null,
    input.checkProxyFallback === null || input.checkProxyFallback === undefined
      ? null
      : input.checkProxyFallback
        ? 1
        : 0,
    input.groupKey ?? null,
    input.sortOrder ?? 0,
    input.enabled === false ? 0 : 1,
    now,
    now,
  ]

  if (existing) {
    await env.UPTIMEFLARE_D1.prepare(
      `UPDATE monitors SET
         name = ?, method = ?, target = ?, tooltip = ?, status_page_link = ?,
         hide_latency_chart = ?, expected_codes = ?, timeout = ?, headers = ?, body = ?,
         response_keyword = ?, response_forbidden_keyword = ?, check_proxy = ?,
         check_proxy_fallback = ?, group_key = ?, sort_order = ?, enabled = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        values[1],
        values[2],
        values[3],
        values[4],
        values[5],
        values[6],
        values[7],
        values[8],
        values[9],
        values[10],
        values[11],
        values[12],
        values[13],
        values[14],
        values[15],
        values[16],
        values[17],
        values[18],
        id
      )
      .run()
  } else {
    await env.UPTIMEFLARE_D1.prepare(
      `INSERT INTO monitors (
         id, name, method, target, tooltip, status_page_link, hide_latency_chart,
         expected_codes, timeout, headers, body, response_keyword,
         response_forbidden_keyword, check_proxy, check_proxy_fallback, group_key,
         sort_order, enabled, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(...values)
      .run()
  }

  const saved = await getMonitor(env, id)
  if (!saved) throw new Error('Failed to persist monitor')
  return saved
}

export async function deleteMonitor(env: DbEnv, id: string): Promise<void> {
  await ensureSchema(env)
  await env.UPTIMEFLARE_D1.prepare('DELETE FROM monitors WHERE id = ?').bind(id).run()
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

async function readSettingRaw(env: DbEnv, key: string): Promise<string | null> {
  await ensureSchema(env)
  const row = await env.UPTIMEFLARE_D1.prepare('SELECT value FROM settings WHERE key = ?')
    .bind(key)
    .first<{ value: string }>()
  return row?.value ?? null
}

export async function getSetting<T>(env: DbEnv, key: string, fallback: T): Promise<T> {
  const raw = await readSettingRaw(env, key)
  if (raw === null) return fallback
  return parseSettingValue(raw, fallback)
}

function parseSettingValue<T>(raw: string, fallback: T): T {
  try {
    const parsed = JSON.parse(raw)
    if (parsed === null || parsed === undefined) return fallback
    // Merge onto defaults so newly added fields keep working for old installs.
    const bothPlainObjects =
      !Array.isArray(parsed) &&
      !Array.isArray(fallback) &&
      typeof parsed === 'object' &&
      fallback !== null &&
      typeof fallback === 'object'
    if (bothPlainObjects) {
      return { ...(fallback as any), ...parsed } as T
    }
    return parsed as T
  } catch {
    return fallback
  }
}

/**
 * Read everything the public status page needs from `settings` (page, groups,
 * security) with a single query instead of one round trip per key.
 */
export async function getPublicSettings(env: DbEnv): Promise<{
  page: PageSettings
  groups: GroupDef[]
  security: SecuritySettings
}> {
  await ensureSchema(env)
  const { results } = await env.UPTIMEFLARE_D1.prepare(
    `SELECT key, value FROM settings WHERE key IN (?, ?, ?)`
  )
    .bind(SETTING_KEYS.page, SETTING_KEYS.groups, SETTING_KEYS.security)
    .all<{ key: string; value: string }>()

  const raw = new Map<string, string>()
  for (const row of results || []) raw.set(row.key, row.value)

  const rawPage = raw.get(SETTING_KEYS.page)
  const rawGroups = raw.get(SETTING_KEYS.groups)
  const rawSecurity = raw.get(SETTING_KEYS.security)

  const page =
    rawPage != null ? parseSettingValue(rawPage, DEFAULT_PAGE_SETTINGS) : DEFAULT_PAGE_SETTINGS
  const groupsRaw =
    rawGroups != null ? parseSettingValue<GroupDef[]>(rawGroups, DEFAULT_GROUPS) : DEFAULT_GROUPS
  const groups = [...(Array.isArray(groupsRaw) ? groupsRaw : DEFAULT_GROUPS)].sort(
    (a, b) => a.order - b.order
  )
  const security =
    rawSecurity != null
      ? parseSettingValue(rawSecurity, DEFAULT_SECURITY_SETTINGS)
      : DEFAULT_SECURITY_SETTINGS

  return { page, groups, security }
}

export async function setSetting(env: DbEnv, key: string, value: unknown): Promise<void> {
  await ensureSchema(env)
  await env.UPTIMEFLARE_D1.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  )
    .bind(key, JSON.stringify(value), nowSec())
    .run()
}

export const getPageSettings = (env: DbEnv) =>
  getSetting<PageSettings>(env, SETTING_KEYS.page, DEFAULT_PAGE_SETTINGS)

export const getGroups = (env: DbEnv) =>
  getSetting<GroupDef[]>(env, SETTING_KEYS.groups, DEFAULT_GROUPS).then((groups) =>
    [...groups].sort((a, b) => a.order - b.order)
  )

export const getNotificationSettings = (env: DbEnv) =>
  getSetting<NotificationSettings>(
    env,
    SETTING_KEYS.notification,
    DEFAULT_NOTIFICATION_SETTINGS
  )

export const getSecuritySettings = (env: DbEnv) =>
  getSetting<SecuritySettings>(env, SETTING_KEYS.security, DEFAULT_SECURITY_SETTINGS)

export const getWorkerSettings = (env: DbEnv) =>
  getSetting<WorkerSettings>(env, SETTING_KEYS.worker, DEFAULT_WORKER_SETTINGS)

// ---------------------------------------------------------------------------
// Incidents
// ---------------------------------------------------------------------------

function mapIncidentRow(row: any): IncidentRow {
  return {
    id: Number(row.id),
    monitorId: toNullableString(row.monitor_id),
    source: row.source === 'auto' ? 'auto' : 'manual',
    title: row.title,
    body: row.body ?? '',
    status: row.status as IncidentStatus,
    startedAt: Number(row.started_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
    resolvedAt: row.resolved_at === null || row.resolved_at === undefined ? null : Number(row.resolved_at),
  }
}

export async function listIncidents(
  env: DbEnv,
  opts: { onlyActive?: boolean; limit?: number } = {}
): Promise<IncidentRow[]> {
  await ensureSchema(env)
  const limit = opts.limit ?? 100
  const sql = opts.onlyActive
    ? `SELECT * FROM incidents WHERE status != 'RESOLVED' ORDER BY started_at DESC LIMIT ?`
    : `SELECT * FROM incidents ORDER BY started_at DESC LIMIT ?`
  const { results } = await env.UPTIMEFLARE_D1.prepare(sql).bind(limit).all()
  return (results || []).map(mapIncidentRow)
}

export async function getIncident(env: DbEnv, id: number): Promise<IncidentRow | null> {
  await ensureSchema(env)
  const row = await env.UPTIMEFLARE_D1.prepare('SELECT * FROM incidents WHERE id = ?')
    .bind(id)
    .first()
  return row ? mapIncidentRow(row) : null
}

export async function createIncident(env: DbEnv, input: IncidentInput): Promise<IncidentRow> {
  await ensureSchema(env)
  const now = nowSec()
  const startedAt = input.startedAt ?? now
  const status = input.status ?? 'INVESTIGATING'
  const resolvedAt = status === 'RESOLVED' ? now : null
  const res = await env.UPTIMEFLARE_D1.prepare(
    `INSERT INTO incidents (monitor_id, source, title, body, status, started_at, updated_at, resolved_at)
     VALUES (?, 'manual', ?, ?, ?, ?, ?, ?)`
  )
    .bind(input.monitorId ?? null, input.title, input.body ?? '', status, startedAt, now, resolvedAt)
    .run()
  const id = Number(res.meta?.last_row_id)
  const created = await getIncident(env, id)
  if (!created) throw new Error('Failed to persist incident')
  return created
}

export async function updateIncident(
  env: DbEnv,
  id: number,
  patch: Partial<IncidentInput>
): Promise<IncidentRow | null> {
  await ensureSchema(env)
  const existing = await getIncident(env, id)
  if (!existing) return null
  const now = nowSec()
  const status = patch.status ?? existing.status
  const resolvedAt =
    status === 'RESOLVED' ? (existing.resolvedAt ?? now) : null
  await env.UPTIMEFLARE_D1.prepare(
    `UPDATE incidents SET monitor_id = ?, title = ?, body = ?, status = ?,
       started_at = ?, updated_at = ?, resolved_at = ? WHERE id = ?`
  )
    .bind(
      patch.monitorId === undefined ? existing.monitorId ?? null : patch.monitorId,
      patch.title ?? existing.title,
      patch.body ?? existing.body,
      status,
      patch.startedAt ?? existing.startedAt,
      now,
      resolvedAt,
      id
    )
    .run()
  return getIncident(env, id)
}

export async function deleteIncident(env: DbEnv, id: number): Promise<void> {
  await ensureSchema(env)
  await env.UPTIMEFLARE_D1.prepare('DELETE FROM incidents WHERE id = ?').bind(id).run()
}

/** Open auto-generated incident for a monitor, if any. */
export async function findOpenAutoIncident(
  env: DbEnv,
  monitorId: string
): Promise<IncidentRow | null> {
  await ensureSchema(env)
  const row = await env.UPTIMEFLARE_D1.prepare(
    `SELECT * FROM incidents
     WHERE source = 'auto' AND monitor_id = ? AND status != 'RESOLVED'
     ORDER BY started_at DESC LIMIT 1`
  )
    .bind(monitorId)
    .first()
  return row ? mapIncidentRow(row) : null
}

/** Used by the worker to keep the incident lifecycle in sync with downtime. */
export async function upsertAutoIncident(
  env: DbEnv,
  monitorId: string,
  monitorName: string,
  reason: string,
  isUp: boolean,
  timeNow: number
): Promise<void> {
  const open = await findOpenAutoIncident(env, monitorId)
  if (isUp) {
    if (open) {
      await env.UPTIMEFLARE_D1.prepare(
        `UPDATE incidents SET status = 'RESOLVED', body = ?, updated_at = ?, resolved_at = ? WHERE id = ?`
      )
        .bind(reason, timeNow, timeNow, open.id)
        .run()
    }
    return
  }

  if (!open) {
    await env.UPTIMEFLARE_D1.prepare(
      `INSERT INTO incidents (monitor_id, source, title, body, status, started_at, updated_at, resolved_at)
       VALUES (?, 'auto', ?, ?, 'INVESTIGATING', ?, ?, NULL)`
    )
      .bind(monitorId, `${monitorName} is down`, reason, timeNow, timeNow)
      .run()
    return
  }

  if (open.body !== reason) {
    await env.UPTIMEFLARE_D1.prepare(
      `UPDATE incidents SET body = ?, updated_at = ? WHERE id = ?`
    )
      .bind(reason, timeNow, open.id)
      .run()
  }
}

// ---------------------------------------------------------------------------
// Maintenances
// ---------------------------------------------------------------------------

function mapMaintenanceRow(row: any): MaintenanceRow {
  return {
    id: Number(row.id),
    title: row.title,
    body: row.body ?? '',
    monitorIds: parseJson<string[]>(row.monitor_ids, []),
    start: Number(row.start ?? 0),
    end: row.end === null || row.end === undefined ? null : Number(row.end),
    color: toNullableString(row.color),
    status: (row.status as MaintenanceStatus) || null,
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  }
}

// Re-exported so existing server callers keep working; the implementation lives
// in util/maintenance.ts so client components can use it without pulling in D1.
export { deriveMaintenanceStatus } from '../util/maintenance'

export async function listMaintenances(env: DbEnv): Promise<MaintenanceRow[]> {
  await ensureSchema(env)
  const { results } = await env.UPTIMEFLARE_D1.prepare(
    'SELECT * FROM maintenances ORDER BY start DESC'
  ).all()
  return (results || []).map(mapMaintenanceRow)
}

export async function getMaintenance(env: DbEnv, id: number): Promise<MaintenanceRow | null> {
  await ensureSchema(env)
  const row = await env.UPTIMEFLARE_D1.prepare('SELECT * FROM maintenances WHERE id = ?')
    .bind(id)
    .first()
  return row ? mapMaintenanceRow(row) : null
}

function toEpochSeconds(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') {
    // Accept both seconds and milliseconds from the UI.
    return value > 1e12 ? Math.round(value / 1000) : Math.round(value)
  }
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? null : Math.round(parsed / 1000)
}

export async function saveMaintenance(
  env: DbEnv,
  input: MaintenanceInput,
  id?: number
): Promise<MaintenanceRow> {
  await ensureSchema(env)
  const now = nowSec()
  const start = toEpochSeconds(input.start)
  if (start === null) throw new Error('Invalid maintenance start time')
  const end = toEpochSeconds(input.end ?? null)
  const monitorIds = JSON.stringify(input.monitorIds ?? [])

  if (id) {
    await env.UPTIMEFLARE_D1.prepare(
      `UPDATE maintenances SET title = ?, body = ?, monitor_ids = ?, start = ?, end = ?,
         color = ?, status = ?, updated_at = ? WHERE id = ?`
    )
      .bind(
        input.title,
        input.body ?? '',
        monitorIds,
        start,
        end,
        input.color ?? null,
        input.status ?? null,
        now,
        id
      )
      .run()
  } else {
    await env.UPTIMEFLARE_D1.prepare(
      `INSERT INTO maintenances (title, body, monitor_ids, start, end, color, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        input.title,
        input.body ?? '',
        monitorIds,
        start,
        end,
        input.color ?? null,
        input.status ?? null,
        now,
        now
      )
      .run()
  }

  if (id) {
    const updated = await getMaintenance(env, id)
    if (!updated) throw new Error('Maintenance not found')
    return updated
  }
  const { results } = await env.UPTIMEFLARE_D1.prepare(
    'SELECT * FROM maintenances ORDER BY id DESC LIMIT 1'
  ).all()
  return mapMaintenanceRow((results || [])[0])
}

export async function deleteMaintenance(env: DbEnv, id: number): Promise<void> {
  await ensureSchema(env)
  await env.UPTIMEFLARE_D1.prepare('DELETE FROM maintenances WHERE id = ?').bind(id).run()
}

// ---------------------------------------------------------------------------
// Admin users & audit log
// ---------------------------------------------------------------------------

function mapUserRow(row: any): AdminUserRow {
  return {
    id: Number(row.id),
    username: row.username,
    passwordHash: row.password_hash,
    role: row.role === 'viewer' ? 'viewer' : 'admin',
    disabled: toBool(row.disabled),
    createdAt: Number(row.created_at ?? 0),
    lastLoginAt: row.last_login_at === null || row.last_login_at === undefined ? null : Number(row.last_login_at),
  }
}

export function toPublicUser(user: AdminUserRow): PublicAdminUser {
  const { passwordHash: _ignored, ...rest } = user
  return rest
}

export async function countUsers(env: DbEnv): Promise<number> {
  await ensureSchema(env)
  const row = await env.UPTIMEFLARE_D1.prepare('SELECT COUNT(*) AS c FROM admin_users').first<{
    c: number
  }>()
  return Number(row?.c ?? 0)
}

export async function listUsers(env: DbEnv): Promise<PublicAdminUser[]> {
  await ensureSchema(env)
  const { results } = await env.UPTIMEFLARE_D1.prepare(
    'SELECT * FROM admin_users ORDER BY id ASC'
  ).all()
  return (results || []).map((r) => toPublicUser(mapUserRow(r)))
}

export async function getUserByUsername(env: DbEnv, username: string): Promise<AdminUserRow | null> {
  await ensureSchema(env)
  const row = await env.UPTIMEFLARE_D1.prepare('SELECT * FROM admin_users WHERE username = ?')
    .bind(username)
    .first()
  return row ? mapUserRow(row) : null
}

export async function getUserById(env: DbEnv, id: number): Promise<AdminUserRow | null> {
  await ensureSchema(env)
  const row = await env.UPTIMEFLARE_D1.prepare('SELECT * FROM admin_users WHERE id = ?')
    .bind(id)
    .first()
  return row ? mapUserRow(row) : null
}

export async function createUser(
  env: DbEnv,
  username: string,
  passwordHash: string,
  role: 'admin' | 'viewer' = 'admin'
): Promise<PublicAdminUser> {
  await ensureSchema(env)
  await env.UPTIMEFLARE_D1.prepare(
    'INSERT INTO admin_users (username, password_hash, role, disabled, created_at) VALUES (?, ?, ?, 0, ?)'
  )
    .bind(username, passwordHash, role, nowSec())
    .run()
  const created = await getUserByUsername(env, username)
  if (!created) throw new Error('Failed to create user')
  return toPublicUser(created)
}

export async function updateUser(
  env: DbEnv,
  id: number,
  patch: { passwordHash?: string; role?: 'admin' | 'viewer'; disabled?: boolean }
): Promise<PublicAdminUser | null> {
  await ensureSchema(env)
  const existing = await getUserById(env, id)
  if (!existing) return null
  await env.UPTIMEFLARE_D1.prepare(
    'UPDATE admin_users SET password_hash = ?, role = ?, disabled = ? WHERE id = ?'
  )
    .bind(
      patch.passwordHash ?? existing.passwordHash,
      patch.role ?? existing.role,
      patch.disabled === undefined ? (existing.disabled ? 1 : 0) : patch.disabled ? 1 : 0,
      id
    )
    .run()
  const updated = await getUserById(env, id)
  return updated ? toPublicUser(updated) : null
}

export async function deleteUser(env: DbEnv, id: number): Promise<void> {
  await ensureSchema(env)
  await env.UPTIMEFLARE_D1.prepare('DELETE FROM admin_sessions WHERE user_id = ?').bind(id).run()
  await env.UPTIMEFLARE_D1.prepare('DELETE FROM admin_users WHERE id = ?').bind(id).run()
}

export async function touchUserLogin(env: DbEnv, id: number): Promise<void> {
  await env.UPTIMEFLARE_D1.prepare('UPDATE admin_users SET last_login_at = ? WHERE id = ?')
    .bind(nowSec(), id)
    .run()
}

export async function writeAudit(
  env: DbEnv,
  entry: { username?: string | null; action: string; target?: string | null; detail?: unknown; ip?: string | null }
): Promise<void> {
  await ensureSchema(env)
  await env.UPTIMEFLARE_D1.prepare(
    'INSERT INTO audit_log (username, action, target, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(
      entry.username ?? null,
      entry.action,
      entry.target ?? null,
      entry.detail === undefined ? null : JSON.stringify(entry.detail),
      entry.ip ?? null,
      nowSec()
    )
    .run()
}

export async function listAudit(env: DbEnv, limit = 100): Promise<any[]> {
  await ensureSchema(env)
  const { results } = await env.UPTIMEFLARE_D1.prepare(
    'SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ?'
  )
    .bind(limit)
    .all()
  return (results || []).map((row: any) => ({
    id: Number(row.id),
    username: row.username,
    action: row.action,
    target: row.target,
    detail: parseJson<unknown>(row.detail, row.detail),
    ip: row.ip,
    createdAt: Number(row.created_at ?? 0),
  }))
}
