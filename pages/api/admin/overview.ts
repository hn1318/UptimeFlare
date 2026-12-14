import { NextRequest } from 'next/server'
import {
  countUsers,
  deriveMaintenanceStatus,
  getGroups,
  getNotificationSettings,
  getPageSettings,
  listAudit,
  listIncidents,
  listMaintenances,
  listMonitors,
} from '@/lib/models'
import { computeMonitorStatuses, loadState } from '@/lib/status'
import { buildSummary } from '@/lib/summary'
import { getEnv, handleApiError, json, requireAdmin } from '@/lib/http'

export const runtime = 'edge'

export default async function handler(req: NextRequest): Promise<Response> {
  if (req.method !== 'GET') {
    return json({ error: 'Method not allowed' }, { status: 405 })
  }

  try {
    const env = getEnv()
    const auth = await requireAdmin(req)
    if ('response' in auth) return auth.response

    const now = Math.round(Date.now() / 1000)
    const [state, monitors, incidents, maintenances, notification, page, groups, userCount, audit] =
      await Promise.all([
        loadState(env),
        listMonitors(env),
        listIncidents(env, { onlyActive: true, limit: 50 }),
        listMaintenances(env),
        getNotificationSettings(env),
        getPageSettings(env),
        getGroups(env),
        countUsers(env),
        listAudit(env, 8),
      ])

    const statuses = computeMonitorStatuses(state, monitors.filter((m) => m.enabled))
    const summary = buildSummary({
      page,
      groups,
      monitors: statuses,
      incidents,
      maintenances,
      lastUpdate: state.data.lastUpdate,
      url: new URL(req.url).origin,
      now,
    })

    return json({
      pageStatus: summary.page.status,
      lastUpdate: state.data.lastUpdate,
      monitors: {
        total: monitors.length,
        enabled: monitors.filter((m) => m.enabled).length,
        down: statuses.filter((s) => !s.up).length,
      },
      incidents: {
        open: incidents.length,
        auto: incidents.filter((i) => i.source === 'auto').length,
        manual: incidents.filter((i) => i.source === 'manual').length,
      },
      maintenances: {
        total: maintenances.length,
        inProgress: maintenances.filter((m) => deriveMaintenanceStatus(m, now) === 'INPROGRESS')
          .length,
        upcoming: maintenances.filter((m) => deriveMaintenanceStatus(m, now) === 'NOTSTARTEDYET')
          .length,
      },
      notifications: {
        total: notification.channels.length,
        enabled: notification.channels.filter((c) => c.enabled).length,
      },
      users: userCount,
      recentAudit: audit,
      statuses,
    })
  } catch (err) {
    return handleApiError(err)
  }
}
