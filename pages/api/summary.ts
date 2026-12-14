import { NextRequest } from 'next/server'
import { ensureSeeded } from '@/lib/seed'
import {
  getGroups,
  getPageSettings,
  getSecuritySettings,
  listIncidents,
  listMaintenances,
  listMonitors,
} from '@/lib/models'
import { computeMonitorStatuses, loadState } from '@/lib/status'
import { buildSummary } from '@/lib/summary'
import { CORS_HEADERS, getEnv, guardStatusPage, handleApiError } from '@/lib/http'

export const runtime = 'edge'

const headers = {
  ...CORS_HEADERS,
  'Cache-Control': 'no-store, max-age=0, must-revalidate',
}

export default async function handler(req: NextRequest): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers })
  }

  try {
    const env = getEnv()
    await ensureSeeded(env)

    const security = await getSecuritySettings(env)
    if (!security.summaryPublic) {
      const denied = await guardStatusPage(req)
      if (denied) return denied
    }

    const [state, monitors, groups, page, incidents, maintenances] = await Promise.all([
      loadState(env),
      listMonitors(env, { onlyEnabled: true }),
      getGroups(env),
      getPageSettings(env),
      listIncidents(env, { onlyActive: true, limit: 50 }),
      listMaintenances(env),
    ])

    const payload = buildSummary({
      page,
      groups,
      monitors: computeMonitorStatuses(state, monitors),
      incidents,
      maintenances,
      lastUpdate: state.data.lastUpdate,
      url: new URL(req.url).origin,
    })

    return new Response(JSON.stringify(payload), { headers })
  } catch (err) {
    return handleApiError(err)
  }
}
