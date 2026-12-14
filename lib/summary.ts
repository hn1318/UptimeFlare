// Builds the Instatus-compatible `/summary.json` payload.
// NOTE: pure function over plain inputs so it can be reused/tested easily.

import type {
  GroupDef,
  IncidentRow,
  MaintenanceRow,
  PageSettings,
  PageStatus,
  SummaryComponent,
  SummaryIncident,
  SummaryMaintenance,
  SummaryPayload,
} from '../types/db'
import { deriveMaintenanceStatus } from './models'

export type MonitorStatusInput = {
  id: string
  name: string
  groupKey: string | null
  up: boolean
  latency: number | null
  location: string | null
  message: string | null
  uptime: number | null
}

function iso(sec: number | null | undefined): string | null {
  if (!sec) return null
  return new Date(sec * 1000).toISOString()
}

export function buildSummary(params: {
  page: PageSettings
  groups: GroupDef[]
  monitors: MonitorStatusInput[]
  incidents: IncidentRow[]
  maintenances: MaintenanceRow[]
  lastUpdate: number
  url: string
  now?: number
}): SummaryPayload {
  const now = params.now ?? Math.round(Date.now() / 1000)

  const maintenanceStatus = new Map<number, string>()
  for (const m of params.maintenances) {
    maintenanceStatus.set(m.id, deriveMaintenanceStatus(m, now))
  }

  const activeMaintenances = params.maintenances.filter(
    (m) => maintenanceStatus.get(m.id) === 'INPROGRESS'
  )
  const monitorsUnderMaintenance = new Set<string>()
  for (const m of activeMaintenances) {
    for (const id of m.monitorIds || []) monitorsUnderMaintenance.add(id)
  }

  const openIncidents = params.incidents.filter((i) => i.status !== 'RESOLVED')
  const downOutsideMaintenance = params.monitors.filter(
    (m) => !m.up && !monitorsUnderMaintenance.has(m.id)
  )

  let pageStatus: PageStatus = 'UP'
  if (downOutsideMaintenance.length > 0 || openIncidents.length > 0) {
    pageStatus = 'HASISSUES'
  } else if (activeMaintenances.length > 0) {
    pageStatus = 'UNDERMAINTENANCE'
  }

  const groupNameByKey = new Map<string, string>()
  for (const g of params.groups) groupNameByKey.set(g.key, g.name)

  const components: SummaryComponent[] = params.monitors.map((m) => {
    let status: PageStatus = 'UP'
    if (monitorsUnderMaintenance.has(m.id)) status = 'UNDERMAINTENANCE'
    else if (!m.up) status = 'HASISSUES'
    return {
      id: m.id,
      name: m.name,
      group: m.groupKey ? (groupNameByKey.get(m.groupKey) ?? m.groupKey) : null,
      status,
      up: m.up,
      latency: m.latency,
      location: m.location,
      uptime: m.uptime,
      message: m.message,
    }
  })

  const monitorDownById = new Map<string, boolean>()
  for (const m of params.monitors) monitorDownById.set(m.id, m.up)

  const activeIncidents: SummaryIncident[] = openIncidents.map((i) => {
    const monitorDown = i.monitorId ? monitorDownById.get(i.monitorId) === false : false
    return {
      id: String(i.id),
      name: i.title,
      started: iso(i.startedAt) ?? new Date(now * 1000).toISOString(),
      status: i.status,
      impact: monitorDown ? 'MAJOROUTAGE' : 'PARTIALOUTAGE',
      resolved: false,
      updates: [
        {
          id: String(i.id),
          message: i.body || i.title,
          started: iso(i.updatedAt) ?? new Date(now * 1000).toISOString(),
          status: i.status,
        },
      ],
    }
  })

  const activeMaintenancePayload: SummaryMaintenance[] = params.maintenances
    .filter((m) => maintenanceStatus.get(m.id) !== 'COMPLETED')
    .map((m) => {
      const end = m.end ?? null
      const durationMinutes = Math.max(0, Math.round(((end ?? now) - m.start) / 60))
      return {
        id: String(m.id),
        name: m.title,
        start: iso(m.start) ?? new Date(now * 1000).toISOString(),
        end: iso(end),
        status: maintenanceStatus.get(m.id) as any,
        duration: String(durationMinutes),
        body: m.body,
        monitors: m.monitorIds || [],
        updates: [],
      }
    })

  return {
    page: {
      name: params.page.title,
      url: params.url,
      status: pageStatus,
      updatedAt: iso(params.lastUpdate) ?? new Date(now * 1000).toISOString(),
    },
    activeIncidents,
    activeMaintenances: activeMaintenancePayload,
    components,
    generatedAt: new Date(now * 1000).toISOString(),
  }
}
