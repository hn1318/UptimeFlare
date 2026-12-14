import { MonitorTarget } from '../../types/config'
import type { DbEnv, NotificationSettings } from '../../types/db'
import { listMaintenances, deriveMaintenanceStatus } from '../../lib/models'
import { formatStatusChangeMessage, notifyAll } from '../../lib/notify'

async function getWorkerLocation() {
  const res = await fetch('https://cloudflare.com/cdn-cgi/trace')
  const text = await res.text()

  const colo = /^colo=(.*)$/m.exec(text)?.[1]
  return colo
}

const fetchTimeout = (
  url: string,
  ms: number,
  { signal, ...options }: RequestInit<RequestInitCfProperties> | undefined = {}
): Promise<Response> => {
  const controller = new AbortController()
  const promise = fetch(url, { signal: controller.signal, ...options })
  if (signal) signal.addEventListener('abort', () => controller.abort())
  const timeout = setTimeout(() => controller.abort(), ms)
  return promise.finally(() => clearTimeout(timeout))
}

function withTimeout<T>(millis: number, promise: Promise<T>): Promise<T> {
  const timeout = new Promise<T>((resolve, reject) =>
    setTimeout(() => reject(new Error(`Promise timed out after ${millis}ms`)), millis)
  )

  return Promise.race([promise, timeout])
}

/**
 * Send a status change notification through every enabled channel.
 * Skips monitors on the skip list and monitors currently in maintenance.
 */
const formatAndNotify = async (
  env: DbEnv,
  settings: NotificationSettings,
  monitor: MonitorTarget,
  isUp: boolean,
  timeIncidentStart: number,
  timeNow: number,
  reason: string
) => {
  const skipList = settings.skipNotificationIds
  if (skipList && skipList.includes(monitor.id)) {
    console.log(`Skipping notification for ${monitor.name} (${monitor.id} in skipNotificationIds)`)
    return
  }

  // Skip notification if the monitor is covered by an in-progress maintenance
  const maintenances = await listMaintenances(env)
  const now = timeNow
  const inMaintenance = maintenances.some(
    (m) =>
      deriveMaintenanceStatus(m, now) === 'INPROGRESS' && (m.monitorIds || []).includes(monitor.id)
  )
  if (inMaintenance) {
    console.log(`Skipping notification for ${monitor.name} (in maintenance)`)
    return
  }

  if (!settings.channels || settings.channels.filter((c) => c.enabled).length === 0) {
    console.log(`No notification channel enabled, skipping notification for ${monitor.name}`)
    return
  }

  const message = formatStatusChangeMessage(
    monitor.name,
    isUp,
    timeIncidentStart,
    timeNow,
    reason,
    settings.timeZone || 'Etc/GMT'
  )

  const results = await notifyAll(settings, message)
  for (const r of results) {
    if (!r.ok) {
      console.log(`Notification to ${r.channel} (${r.type}) failed: ${r.error}`)
    }
  }
}

export { getWorkerLocation, fetchTimeout, withTimeout, formatAndNotify }
