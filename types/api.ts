// Shape of the response returned by `GET /api/status`, shared between the edge
// API route and the client polling hook.

import type { PublicMonitorTarget } from './config'
import type { GroupDef, MaintenanceRow, PageSettings } from './db'

export type StatusSnapshot = {
  /** False when the client fingerprint already matched the server data. */
  changed: boolean
  fingerprint: string
  /** State blob timestamp (`lastUpdate` seconds); 0 when there is no data yet. */
  updatedAt?: number
  stateStr?: string
  monitors?: PublicMonitorTarget[]
  maintenances?: MaintenanceRow[]
  maintenanceMonitorIds?: string[]
  monitorNames?: Record<string, string>
  page?: PageSettings
  groups?: GroupDef[]
}
