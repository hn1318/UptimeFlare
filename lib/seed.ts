// One-time migration of the legacy `uptime.config.ts` into the database.
// After this runs, the admin UI is the source of truth and the config file is
// only used as a fallback for freshly created deployments.
// NOTE: bundled by both the Cloudflare Worker and the Next.js app.

import { maintenances as configMaintenances, pageConfig, workerConfig } from '../uptime.config'
import type { DbEnv, GroupDef, NotificationChannel, NotificationSettings } from '../types/db'
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  DEFAULT_PAGE_SETTINGS,
  DEFAULT_SECURITY_SETTINGS,
  DEFAULT_WORKER_SETTINGS,
} from '../types/db'
import { ensureSchema, nowSec } from './db'
import { getSetting, setSetting, SETTING_KEYS } from './models'

const SEED_FLAG = 'seeded'

function slugKey(name: string, index: number): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return slug || `group_${index}`
}

function toEpochSeconds(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return value > 1e12 ? Math.round(value / 1000) : Math.round(value)
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? null : Math.round(parsed / 1000)
}

/** Derive the initial group list + monitor->group mapping from pageConfig.group. */
function buildGroupsFromConfig(): { groups: GroupDef[]; keyByName: Map<string, string> } {
  const configGroup = (pageConfig as any).group as Record<string, string[]> | undefined
  const groups: GroupDef[] = []
  const keyByName = new Map<string, string>()

  if (configGroup && Object.keys(configGroup).length > 0) {
    Object.keys(configGroup).forEach((name, index) => {
      const key = slugKey(name, index)
      keyByName.set(name, key)
      const lower = name.toLowerCase()
      groups.push({
        key,
        name: name.replace(/^[^\u4e00-\u9fa5\w]+\s*/, ''),
        icon: lower.includes('public') ? 'globe' : lower.includes('private') ? 'lock' : 'folder',
        order: index,
      })
    })
  }

  return { groups, keyByName }
}

function buildNotificationFromConfig(): NotificationSettings {
  const legacy = workerConfig.notification
  const channels: NotificationChannel[] = []
  if (legacy?.webhook) {
    const webhooks = Array.isArray(legacy.webhook) ? legacy.webhook : [legacy.webhook]
    webhooks.forEach((w, index) => {
      channels.push({
        id: `legacy_webhook_${index + 1}`,
        name: webhooks.length > 1 ? `Webhook ${index + 1}` : 'Webhook',
        type: 'webhook',
        enabled: true,
        config: {
          url: w.url,
          method: w.method,
          headers: w.headers,
          payloadType: w.payloadType,
          payload: w.payload,
          timeout: w.timeout,
        },
      })
    })
  }

  return {
    timeZone: legacy?.timeZone ?? DEFAULT_NOTIFICATION_SETTINGS.timeZone,
    gracePeriod: legacy?.gracePeriod,
    skipNotificationIds: legacy?.skipNotificationIds ?? [],
    skipErrorChangeNotification: legacy?.skipErrorChangeNotification ?? false,
    channels,
  }
}

/**
 * Seed the database from `uptime.config.ts` when it has never been done.
 * Safe to call on every request; it exits immediately once seeded.
 */
let seededInIsolate = false

export async function ensureSeeded(env: DbEnv): Promise<void> {
  // Once the flag has been observed as true in this isolate there is nothing
  // left to do, so skip the settings lookup entirely on the hot path.
  if (seededInIsolate) return
  await ensureSchema(env)

  const existing = await getSetting<boolean>(env, SEED_FLAG, false as any)
  if (existing === true) {
    seededInIsolate = true
    return
  }

  // Claim the seed with a unique token so concurrent isolates cannot double seed.
  const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  const now = nowSec()
  await env.UPTIMEFLARE_D1.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO NOTHING`
  )
    .bind(SEED_FLAG, JSON.stringify(token), now)
    .run()

  const claimed = await env.UPTIMEFLARE_D1.prepare('SELECT value FROM settings WHERE key = ?')
    .bind(SEED_FLAG)
    .first<{ value: string }>()
  let claimedToken: string | null = null
  try {
    claimedToken = claimed ? JSON.parse(claimed.value) : null
  } catch {
    claimedToken = null
  }
  if (claimedToken !== token) {
    // Another isolate already claimed (or completed) the seeding.
    return
  }

  const { groups, keyByName } = buildGroupsFromConfig()
  const configGroup = (pageConfig as any).group as Record<string, string[]> | undefined

  // --- monitors ---
  const monitorCount = await env.UPTIMEFLARE_D1.prepare(
    'SELECT COUNT(*) AS c FROM monitors'
  ).first<{ c: number }>()
  if (Number(monitorCount?.c ?? 0) === 0) {
    const orderById = new Map<string, number>()
    if (configGroup) {
      for (const ids of Object.values(configGroup)) {
        ids.forEach((id, index) => orderById.set(id, index))
      }
    }

    for (const monitor of workerConfig.monitors) {
      let groupKey: string | null = null
      if (configGroup) {
        for (const [name, ids] of Object.entries(configGroup)) {
          if (ids.includes(monitor.id)) {
            groupKey = keyByName.get(name) ?? null
            break
          }
        }
      }

      await env.UPTIMEFLARE_D1.prepare(
        `INSERT INTO monitors (
           id, name, method, target, tooltip, status_page_link, hide_latency_chart,
           expected_codes, timeout, headers, body, response_keyword,
           response_forbidden_keyword, check_proxy, check_proxy_fallback, group_key,
           sort_order, enabled, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT(id) DO NOTHING`
      )
        .bind(
          monitor.id,
          monitor.name,
          monitor.method,
          monitor.target,
          monitor.tooltip ?? null,
          monitor.statusPageLink ?? null,
          monitor.hideLatencyChart ? 1 : 0,
          monitor.expectedCodes ? JSON.stringify(monitor.expectedCodes) : null,
          monitor.timeout ?? null,
          monitor.headers ? JSON.stringify(monitor.headers) : null,
          monitor.body ?? null,
          monitor.responseKeyword ?? null,
          monitor.responseForbiddenKeyword ?? null,
          monitor.checkProxy ?? null,
          monitor.checkProxyFallback === undefined
            ? null
            : monitor.checkProxyFallback
              ? 1
              : 0,
          groupKey,
          orderById.get(monitor.id) ?? 0,
          now,
          now
        )
        .run()
    }
  }

  // --- settings ---
  const pageSettings = {
    ...DEFAULT_PAGE_SETTINGS,
    title: pageConfig.title ?? DEFAULT_PAGE_SETTINGS.title,
    logo: pageConfig.logo ?? '',
    favicon: pageConfig.favicon ?? '',
    links: pageConfig.links ?? [],
    customFooter: pageConfig.customFooter ?? '',
    maintenances: pageConfig.maintenances ?? { upcomingColor: 'gray' },
  }

  if ((await getSetting<unknown>(env, SETTING_KEYS.page, null as any)) === null) {
    await setSetting(env, SETTING_KEYS.page, pageSettings)
  }
  if ((await getSetting<unknown>(env, SETTING_KEYS.groups, null as any)) === null) {
    await setSetting(env, SETTING_KEYS.groups, groups.length > 0 ? groups : [])
  }
  if ((await getSetting<unknown>(env, SETTING_KEYS.notification, null as any)) === null) {
    await setSetting(env, SETTING_KEYS.notification, buildNotificationFromConfig())
  }
  if ((await getSetting<unknown>(env, SETTING_KEYS.security, null as any)) === null) {
    await setSetting(env, SETTING_KEYS.security, {
      ...DEFAULT_SECURITY_SETTINGS,
      statusPagePassword: workerConfig.passwordProtection ?? null,
    })
  }
  if ((await getSetting<unknown>(env, SETTING_KEYS.worker, null as any)) === null) {
    await setSetting(env, SETTING_KEYS.worker, {
      kvWriteCooldownMinutes:
        workerConfig.kvWriteCooldownMinutes ?? DEFAULT_WORKER_SETTINGS.kvWriteCooldownMinutes,
    })
  }

  // --- maintenances ---
  const maintenanceCount = await env.UPTIMEFLARE_D1.prepare(
    'SELECT COUNT(*) AS c FROM maintenances'
  ).first<{ c: number }>()
  if (Number(maintenanceCount?.c ?? 0) === 0 && configMaintenances.length > 0) {
    for (const m of configMaintenances) {
      const start = toEpochSeconds(m.start)
      if (start === null) continue
      await env.UPTIMEFLARE_D1.prepare(
        `INSERT INTO maintenances (title, body, monitor_ids, start, end, color, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)`
      )
        .bind(
          m.title ?? 'Scheduled Maintenance',
          m.body ?? '',
          JSON.stringify(m.monitors ?? []),
          start,
          toEpochSeconds(m.end ?? null),
          m.color ?? null,
          now,
          now
        )
        .run()
    }
  }

  // Mark seeding as complete (replaces the claim token).
  await setSetting(env, SEED_FLAG, true)
  seededInIsolate = true
}
