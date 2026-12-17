import { NextRequest } from 'next/server'
import { ensureSeeded } from '@/lib/seed'
import { getPublicSettings, listMaintenances, listMonitors } from '@/lib/models'
import { getFromStore } from '@/worker/src/store'
import {
  buildMonitorNames,
  computeDataFingerprint,
  computeMaintenanceMonitorIds,
  toPublicMonitor,
  withTimeout,
} from '@/lib/page-data'
import { checkBasicAuth } from '@/lib/auth'
import { CORS_HEADERS, getEnv, handleApiError } from '@/lib/http'
import type { StatusSnapshot } from '@/types/api'

export const runtime = 'edge'

const headers = {
  'Content-Type': 'application/json',
  ...CORS_HEADERS,
  'Cache-Control': 'no-store, max-age=0, must-revalidate',
}

/**
 * Incremental refresh endpoint used by the status page.
 *
 * `GET /api/status?fp=<fingerprint>` returns `{ changed: false }` when the
 * client already has the latest data, otherwise the full snapshot. This lets
 * the page update itself in place without ever reloading the whole document.
 */
export default async function handler(req: NextRequest): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers })
  }

  try {
    const env = getEnv()
    await ensureSeeded(env)

    const data = await withTimeout(
      (async () => {
        const [stateStr, monitors, maintenances, settings] = await Promise.all([
          getFromStore(env as any, 'state'),
          listMonitors(env, { onlyEnabled: true }),
          listMaintenances(env),
          getPublicSettings(env),
        ])
        return { stateStr: stateStr ?? '', monitors, maintenances, settings }
      })(),
      8000,
      'loadStatusSnapshot'
    )

    const { page, groups, security } = data.settings
    if (security.statusPagePassword) {
      if (!checkBasicAuth(req.headers.get('authorization'), security.statusPagePassword)) {
        return new Response(JSON.stringify({ code: 401, message: 'Not authenticated' }), {
          status: 401,
          headers: {
            ...headers,
            'WWW-Authenticate': 'Basic realm="UptimeFlare"',
          },
        })
      }
    }

    const fingerprint = computeDataFingerprint({
      stateStr: data.stateStr,
      monitors: data.monitors,
      maintenances: data.maintenances,
      page,
      groups,
    })

    const clientFingerprint = req.nextUrl.searchParams.get('fp')
    if (clientFingerprint && clientFingerprint === fingerprint) {
      const unchanged: StatusSnapshot = { changed: false, fingerprint }
      return new Response(JSON.stringify(unchanged), { headers })
    }

    let updatedAt = 0
    try {
      updatedAt = Number(JSON.parse(data.stateStr || '{}')?.lastUpdate ?? 0) || 0
    } catch {
      updatedAt = 0
    }

    const monitors = data.monitors.map(toPublicMonitor)
    const payload: StatusSnapshot = {
      changed: true,
      fingerprint,
      updatedAt,
      stateStr: data.stateStr,
      monitors,
      maintenances: data.maintenances,
      maintenanceMonitorIds: computeMaintenanceMonitorIds(data.maintenances),
      monitorNames: buildMonitorNames(monitors),
      page,
      groups,
    }

    return new Response(JSON.stringify(payload), { headers })
  } catch (err) {
    return handleApiError(err)
  }
}
