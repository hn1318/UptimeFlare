import { NextRequest } from 'next/server'
import { ensureSeeded } from '@/lib/seed'
import { getPublicSettings, listIncidents, listMaintenances, listMonitors } from '@/lib/models'
import { computeMonitorStatuses, loadState } from '@/lib/status'
import { buildSummary } from '@/lib/summary'
import { checkBasicAuth } from '@/lib/auth'
import { CORS_HEADERS, getEnv, handleApiError } from '@/lib/http'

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

    const { page, groups, security } = await getPublicSettings(env)
    if (!security.summaryPublic && security.statusPagePassword) {
      if (!checkBasicAuth(req.headers.get('authorization'), security.statusPagePassword)) {
        return new Response(JSON.stringify({ code: 401, message: 'Not authenticated' }), {
          status: 401,
          headers: {
            'Content-Type': 'application/json',
            'WWW-Authenticate': 'Basic realm="UptimeFlare"',
          },
        })
      }
    }

    const [state, monitors, incidents, maintenances] = await Promise.all([
      loadState(env),
      listMonitors(env, { onlyEnabled: true }),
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
