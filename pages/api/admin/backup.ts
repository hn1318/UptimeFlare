import { NextRequest } from 'next/server'
import { ensureSchema, nowSec } from '@/lib/db'
import {
  getGroups,
  getNotificationSettings,
  getPageSettings,
  getSecuritySettings,
  getWorkerSettings,
  listIncidents,
  listMaintenances,
  listMonitors,
  setSetting,
  SETTING_KEYS,
  writeAudit,
} from '@/lib/models'
import type { GroupDef, IncidentRow, MaintenanceRow, MonitorRow } from '@/types/db'
import {
  BadRequest,
  clientIp,
  getEnv,
  handleApiError,
  json,
  readJson,
  requireAdmin,
  requireWriteAdmin,
} from '@/lib/http'

export const runtime = 'edge'

const BACKUP_VERSION = 1

type BackupPayload = {
  version: number
  exportedAt: string
  monitors: MonitorRow[]
  settings: {
    page?: unknown
    groups?: GroupDef[]
    notification?: unknown
    worker?: unknown
  }
  incidents: IncidentRow[]
  maintenances: MaintenanceRow[]
}

function stripSecrets(payload: BackupPayload): BackupPayload {
  // Never export the status page password or channel credentials by default.
  const clone: BackupPayload = JSON.parse(JSON.stringify(payload))
  if (clone.settings && typeof clone.settings.page === 'object' && clone.settings.page) {
    // page settings contain no secrets
  }
  if (clone.settings && typeof clone.settings.notification === 'object') {
    // channel configs contain credentials; redact them
    const n = clone.settings.notification as any
    if (Array.isArray(n?.channels)) {
      n.channels = n.channels.map((c: any) => ({ ...c, config: { redacted: true } }))
    }
  }
  return clone
}

export default async function handler(req: NextRequest): Promise<Response> {
  try {
    const env = getEnv()

    if (req.method === 'GET') {
      const auth = await requireAdmin(req)
      if ('response' in auth) return auth.response

      const includeSecrets = req.nextUrl.searchParams.get('secrets') === '1'
      const [monitors, page, groups, notification, worker, incidents, maintenances] =
        await Promise.all([
          listMonitors(env),
          getPageSettings(env),
          getGroups(env),
          getNotificationSettings(env),
          getWorkerSettings(env),
          listIncidents(env, { limit: 500 }),
          listMaintenances(env),
        ])

      const payload: BackupPayload = {
        version: BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        monitors,
        settings: { page, groups, notification, worker },
        incidents,
        maintenances,
      }

      const body = includeSecrets ? payload : stripSecrets(payload)
      return new Response(JSON.stringify(body, null, 2), {
        headers: {
          'Content-Type': 'application/json',
          'Content-Disposition': `attachment; filename="uptimeflare-backup-${Date.now()}.json"`,
        },
      })
    }

    if (req.method !== 'POST') {
      return json({ error: 'Method not allowed' }, { status: 405 })
    }

    const auth = await requireWriteAdmin(req)
    if ('response' in auth) return auth.response

    const payload = await readJson<BackupPayload>(req)
    if (!payload || typeof payload !== 'object') throw new BadRequest('备份文件格式不正确')
    if (payload.version !== BACKUP_VERSION) {
      throw new BadRequest(`不支持的备份版本：${payload.version}`)
    }
    if (!Array.isArray(payload.monitors)) throw new BadRequest('备份缺少 monitors 数组')

    await ensureSchema(env)
    const now = nowSec()
    const db = env.UPTIMEFLARE_D1

    // --- replace monitors ---
    await db.prepare('DELETE FROM monitors').run()
    for (const m of payload.monitors) {
      await db
        .prepare(
          `INSERT INTO monitors (
             id, name, method, target, tooltip, status_page_link, hide_latency_chart,
             expected_codes, timeout, headers, body, response_keyword,
             response_forbidden_keyword, check_proxy, check_proxy_fallback, group_key,
             sort_order, enabled, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          m.id,
          m.name,
          m.method || 'GET',
          m.target,
          m.tooltip ?? null,
          m.statusPageLink ?? null,
          m.hideLatencyChart ? 1 : 0,
          m.expectedCodes ? JSON.stringify(m.expectedCodes) : null,
          m.timeout ?? null,
          m.headers ? JSON.stringify(m.headers) : null,
          m.body ?? null,
          m.responseKeyword ?? null,
          m.responseForbiddenKeyword ?? null,
          m.checkProxy ?? null,
          m.checkProxyFallback === null || m.checkProxyFallback === undefined
            ? null
            : m.checkProxyFallback
              ? 1
              : 0,
          m.groupKey ?? null,
          m.sortOrder ?? 0,
          m.enabled === false ? 0 : 1,
          m.createdAt || now,
          now
        )
        .run()
    }

    // --- replace incidents ---
    if (Array.isArray(payload.incidents)) {
      await db.prepare('DELETE FROM incidents').run()
      for (const i of payload.incidents) {
        await db
          .prepare(
            `INSERT INTO incidents (id, monitor_id, source, title, body, status, started_at, updated_at, resolved_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            i.id,
            i.monitorId ?? null,
            i.source === 'auto' ? 'auto' : 'manual',
            i.title,
            i.body ?? '',
            i.status,
            i.startedAt,
            i.updatedAt ?? now,
            i.resolvedAt ?? null
          )
          .run()
      }
    }

    // --- replace maintenances ---
    if (Array.isArray(payload.maintenances)) {
      await db.prepare('DELETE FROM maintenances').run()
      for (const m of payload.maintenances) {
        await db
          .prepare(
            `INSERT INTO maintenances (id, title, body, monitor_ids, start, end, color, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            m.id,
            m.title,
            m.body ?? '',
            JSON.stringify(m.monitorIds ?? []),
            m.start,
            m.end ?? null,
            m.color ?? null,
            m.status ?? null,
            m.createdAt || now,
            now
          )
          .run()
      }
    }

    // --- settings ---
    const settings = payload.settings || {}
    if (settings.page) await setSetting(env, SETTING_KEYS.page, settings.page)
    if (settings.groups) await setSetting(env, SETTING_KEYS.groups, settings.groups)
    if (settings.worker) await setSetting(env, SETTING_KEYS.worker, settings.worker)
    if (settings.notification) {
      const incoming = settings.notification as any
      const hasRedacted = (incoming.channels || []).some(
        (c: any) => c?.config && c.config.redacted === true
      )
      if (!hasRedacted) {
        await setSetting(env, SETTING_KEYS.notification, incoming)
      }
      // redacted channels are skipped to avoid wiping real credentials
    }

    await writeAudit(env, {
      username: auth.user.username,
      action: 'import_backup',
      detail: {
        monitors: payload.monitors.length,
        incidents: payload.incidents?.length ?? 0,
        maintenances: payload.maintenances?.length ?? 0,
      },
      ip: clientIp(req),
    })

    // security settings are intentionally not imported
    const security = await getSecuritySettings(env)
    return json({ ok: true, securityUntouched: true, sessionTtlHours: security.sessionTtlHours })
  } catch (err) {
    return handleApiError(err)
  }
}
