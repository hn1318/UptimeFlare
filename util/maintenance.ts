// Pure helpers shared by the server (lib/models) and the client components.
// Kept free of any server-only imports so React components can use it.

import type { MaintenanceStatus } from '../types/db'

export type MaintenanceLike = {
  status?: MaintenanceStatus | null
  start: number
  end?: number | null
}

/**
 * Explicit status wins; otherwise derive it from the time window.
 * `start`/`end` are epoch seconds.
 */
export function deriveMaintenanceStatus(
  m: MaintenanceLike,
  now: number = Math.round(Date.now() / 1000)
): MaintenanceStatus {
  if (m.status) return m.status
  if (now < m.start) return 'NOTSTARTEDYET'
  if (m.end && now > m.end) return 'COMPLETED'
  return 'INPROGRESS'
}

export function isMaintenanceActive(m: MaintenanceLike, now?: number): boolean {
  return deriveMaintenanceStatus(m, now) === 'INPROGRESS'
}
