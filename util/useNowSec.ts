import { useEffect, useState } from 'react'

/**
 * Returns the current unix time in seconds, refreshed every `intervalMs`.
 * Pauses updates while the tab is hidden so background tabs stay cheap.
 */
export function useNowSec(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Math.round(Date.now() / 1000))

  useEffect(() => {
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      setNow(Math.round(Date.now() / 1000))
    }
    const timer = setInterval(tick, intervalMs)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [intervalMs])

  return now
}
