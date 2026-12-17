// Server-side data loading helpers for the public status pages and API routes.
// NOTE: bundled by the Next.js app (edge runtime) — no `next/*` imports.

import type { PublicMonitorTarget } from '../types/config'
import type {
  DbEnv,
  GroupDef,
  MaintenanceRow,
  MonitorRow,
  PageSettings,
  SecuritySettings,
} from '../types/db'
import { getFromStore } from '../worker/src/store'
import { getPublicSettings, listMaintenances, listMonitors } from './models'
import { ensureSeeded } from './seed'
import { deriveMaintenanceStatus } from '../util/maintenance'

/** Thrown when loading data from D1 takes longer than the configured budget. */
export class DataTimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`${label} timed out after ${ms}ms`)
    this.name = 'DataTimeoutError'
  }
}

/**
 * Reject when `promise` does not settle within `ms`. Used by SSR so a slow or
 * stuck D1 call renders a friendly degraded page instead of letting Cloudflare
 * abort the function and serve a bare 500 response.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, label = 'operation'): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DataTimeoutError(label, ms)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer)
  }) as Promise<T>
}

export type PublicSettingsBundle = {
  page: PageSettings
  groups: GroupDef[]
  security: SecuritySettings
}

export type StatusPageData = PublicSettingsBundle & {
  stateStr: string
  monitors: MonitorRow[]
  maintenances: MaintenanceRow[]
}

/**
 * Load everything the home page needs with a bounded number of queries:
 * one for the state blob, one for monitors, one for maintenances and one for
 * settings — all in parallel after seeding/schema checks.
 */
export async function loadStatusPageData(
  env: DbEnv,
  timeoutMs = 8000
): Promise<StatusPageData> {
  return withTimeout(
    (async () => {
      await ensureSeeded(env)
      const [stateStr, monitors, maintenances, settings] = await Promise.all([
        getFromStore(env as any, 'state'),
        listMonitors(env, { onlyEnabled: true }),
        listMaintenances(env),
        getPublicSettings(env),
      ])
      return {
        stateStr: stateStr ?? '',
        monitors,
        maintenances,
        ...settings,
      }
    })(),
    timeoutMs,
    'loadStatusPageData'
  )
}

export type IncidentsPageData = PublicSettingsBundle & {
  monitors: MonitorRow[]
  maintenances: MaintenanceRow[]
}

/** Everything `/incidents` needs (no state blob → one query less). */
export async function loadIncidentsPageData(
  env: DbEnv,
  timeoutMs = 8000
): Promise<IncidentsPageData> {
  return withTimeout(
    (async () => {
      await ensureSeeded(env)
      const [monitors, maintenances, settings] = await Promise.all([
        listMonitors(env, { onlyEnabled: true }),
        listMaintenances(env),
        getPublicSettings(env),
      ])
      return { monitors, maintenances, ...settings }
    })(),
    timeoutMs,
    'loadIncidentsPageData'
  )
}

/** Strip probing details before sending a monitor to the browser. */
export function toPublicMonitor(row: MonitorRow): PublicMonitorTarget {
  return {
    id: row.id,
    name: row.name,
    ...(row.tooltip ? { tooltip: row.tooltip } : {}),
    ...(row.statusPageLink ? { statusPageLink: row.statusPageLink } : {}),
    ...(row.hideLatencyChart ? { hideLatencyChart: true } : {}),
    groupKey: row.groupKey ?? null,
  }
}

export function buildMonitorNames(monitors: Array<{ id: string; name: string }>): Record<string, string> {
  const names: Record<string, string> = {}
  for (const m of monitors) names[m.id] = m.name
  return names
}

export function computeMaintenanceMonitorIds(
  maintenances: MaintenanceRow[],
  nowSec = Math.round(Date.now() / 1000)
): string[] {
  return maintenances
    .filter((m) => deriveMaintenanceStatus(m, nowSec) === 'INPROGRESS')
    .flatMap((m) => m.monitorIds || [])
}

/** Small non-cryptographic string hash (FNV-1a 32-bit) used for fingerprints. */
function hashString(input: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

/**
 * Fingerprint of everything the browser renders. Clients send the last
 * fingerprint they saw to `/api/status`; an unchanged fingerprint yields a tiny
 * `{ changed: false }` response instead of re-sending the whole state blob.
 */
export function computeDataFingerprint(data: {
  stateStr: string
  monitors: Array<{ id: string; updatedAt: number }>
  maintenances: Array<{ id: number; updatedAt: number }>
  page: PageSettings
  groups: GroupDef[]
}): string {
  const stateHash = hashString(data.stateStr || '')
  const monitorSig = data.monitors.map((m) => `${m.id}:${m.updatedAt}`).join('|')
  const maintenanceSig = data.maintenances.map((m) => `${m.id}:${m.updatedAt}`).join('|')
  const settingsHash = hashString(`${JSON.stringify(data.page)}|${JSON.stringify(data.groups)}`)
  return [
    stateHash,
    hashString(monitorSig),
    hashString(maintenanceSig),
    settingsHash,
  ].join('.')
}
