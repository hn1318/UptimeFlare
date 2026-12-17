import { NextRequest } from 'next/server'
import { ensureSeeded } from '@/lib/seed'
import { deriveMaintenanceStatus, listMaintenances, listMonitors } from '@/lib/models'
import { computeMonitorStatuses, loadState } from '@/lib/status'
import { CORS_HEADERS, getEnv, guardStatusPage, handleApiError } from '@/lib/http'
import { withTimeout } from '@/lib/page-data'

export const runtime = 'edge'

const headers = {
  'Content-Type': 'application/json',
  ...CORS_HEADERS,
}

export default async function handler(req: NextRequest): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers })
  }

  try {
    const env = getEnv()
    await ensureSeeded(env)

    const denied = await guardStatusPage(req)
    if (denied) return denied

    const [state, monitors, maintenances] = await withTimeout(
      Promise.all([
        loadState(env),
        listMonitors(env, { onlyEnabled: true }),
        listMaintenances(env),
      ]),
      8000,
      'loadStatusData'
    )

    if (state.data.lastUpdate === 0) {
      return new Response(
        JSON.stringify({ error: 'No data available yet', code: 'NO_DATA', updatedAt: 0 }),
        {
          status: 503,
          headers: { ...headers, 'Cache-Control': 'no-store' },
        }
      )
    }

    const statuses = computeMonitorStatuses(state, monitors)
    const monitorPayload: Record<string, any> = {}
    for (const s of statuses) {
      monitorPayload[s.id] = {
        up: s.up,
        latency: s.latency,
        location: s.location,
        message: s.message,
        uptime: s.uptime,
      }
    }

    const now = Math.round(Date.now() / 1000)
    const ret = {
      up: state.data.overallUp,
      down: state.data.overallDown,
      updatedAt: state.data.lastUpdate,
      monitors: monitorPayload,
      maintenances: maintenances.map((m) => ({
        ...m,
        status: deriveMaintenanceStatus(m, now),
      })),
    }

    return new Response(JSON.stringify(ret), { headers })
  } catch (err) {
    return handleApiError(err)
  }
}
