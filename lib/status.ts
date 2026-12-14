// Derives per-monitor status from the stored monitor state.
// NOTE: bundled by the Next.js app (and usable by the Worker).

import type { DbEnv, MonitorRow } from '../types/db'
import { CompactedMonitorStateWrapper, getFromStore } from '../worker/src/store'
import type { MonitorStatusInput } from './summary'

export async function loadState(env: DbEnv): Promise<CompactedMonitorStateWrapper> {
  // `getFromStore` is typed against the Worker's Env, the D1 binding is all it needs.
  return new CompactedMonitorStateWrapper(await getFromStore(env as any, 'state'))
}

function lastOf(arr: unknown): any {
  if (Array.isArray(arr)) return arr.length > 0 ? arr[arr.length - 1] : null
  return arr ?? null
}

/** Compute uptime/ping/up state for every monitor, tolerating missing history. */
export function computeMonitorStatuses(
  state: CompactedMonitorStateWrapper,
  monitors: MonitorRow[]
): MonitorStatusInput[] {
  const now = Date.now() / 1000

  return monitors.map((m) => {
    const record = state.data.incident[m.id]
    if (!record || record.start.length === 0) {
      return {
        id: m.id,
        name: m.name,
        groupKey: m.groupKey ?? null,
        up: true,
        latency: null,
        location: null,
        message: null,
        uptime: null,
      }
    }

    const lastIdx = record.start.length - 1
    const isUp = record.end[lastIdx] !== null

    let latency: number | null = null
    let location: string | null = null
    try {
      const l = state.getLastLatency(m.id)
      latency = l.ping
      location = l.loc
    } catch {
      // no latency data yet
    }

    // Uptime over the retained history window, same maths as the status page.
    const firstStart = record.start[0][0]
    const totalTime = now - firstStart
    let downTime = 0
    for (let i = 0; i < record.start.length; i++) {
      const start = record.start[i][0]
      const end = record.end[i] ?? now
      downTime += end - start
    }
    const uptime = totalTime > 0 ? ((totalTime - downTime) / totalTime) * 100 : null

    const message = isUp ? 'OK' : (lastOf(record.error[lastIdx]) as string | null)

    return {
      id: m.id,
      name: m.name,
      groupKey: m.groupKey ?? null,
      up: isUp,
      latency,
      location,
      message,
      uptime: uptime === null ? null : Number(uptime.toFixed(4)),
    }
  })
}
