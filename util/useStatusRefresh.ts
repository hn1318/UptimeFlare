import { useEffect, useRef } from 'react'
import type { StatusSnapshot } from '@/types/api'

const FETCH_TIMEOUT_MS = 10000

/**
 * Keeps the status page in sync with the backend without ever reloading the
 * page. Polls `/api/status?fp=<fingerprint>`:
 *   - unchanged data  → tiny `{ changed: false }` response, no state update;
 *   - changed data    → parent receives the new snapshot and re-renders in place;
 *   - network failure → keeps the last data, retries with backoff.
 *
 * Polling pauses while the tab is hidden and resumes immediately when it
 * becomes visible again if the last successful fetch is older than the interval.
 */
export function useStatusRefresh(opts: {
  enabled: boolean
  onUpdate: (snapshot: StatusSnapshot) => void
  initialFingerprint?: string
  intervalMs?: number
  initialDelayMs?: number
}): { refresh: () => void } {
  const {
    enabled,
    onUpdate,
    initialFingerprint = '',
    intervalMs = 30000,
    initialDelayMs = intervalMs,
  } = opts

  const fingerprintRef = useRef(initialFingerprint)
  const onUpdateRef = useRef(onUpdate)
  onUpdateRef.current = onUpdate
  const refreshRef = useRef<() => void>(() => {})

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    let inFlight = false
    let failures = 0
    let lastFetchAt = Date.now()

    const schedule = (delay: number) => {
      if (cancelled) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(run, delay)
    }

    async function run() {
      if (cancelled || inFlight) return
      if (document.visibilityState === 'hidden') {
        schedule(intervalMs)
        return
      }
      inFlight = true
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
      const abortTimer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null
      try {
        const fp = fingerprintRef.current
        const url = fp ? `/api/status?fp=${encodeURIComponent(fp)}` : '/api/status'
        const res = await fetch(url, {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
          signal: controller?.signal,
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = (await res.json()) as StatusSnapshot
        if (cancelled) return
        lastFetchAt = Date.now()
        failures = 0
        if (data.fingerprint) fingerprintRef.current = data.fingerprint
        if (data.changed) onUpdateRef.current(data)
        schedule(intervalMs)
      } catch {
        if (cancelled) return
        failures += 1
        // Retry quickly at first (network hiccups), then back off to the interval.
        schedule(Math.min(15000 * failures, intervalMs))
      } finally {
        inFlight = false
        if (abortTimer) clearTimeout(abortTimer)
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetchAt >= intervalMs) {
        run()
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    refreshRef.current = () => {
      if (cancelled || inFlight) return
      if (timer) clearTimeout(timer)
      run()
    }
    schedule(initialDelayMs)

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      refreshRef.current = () => {}
    }
  }, [enabled, intervalMs, initialDelayMs])

  return { refresh: () => refreshRef.current() }
}
