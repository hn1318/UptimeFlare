import { IncidentRecord, MonitorState, PublicMonitorTarget } from '@/types/config'
import { Box, Modal } from '@mantine/core'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MaintenanceRow } from '@/types/db'
const moment = require('moment')
require('moment-precise-range-plugin')

const DAY_LEN = 86400
const BAR_COUNT = 90
const BAR_HEIGHT = 26
const BAR_RADIUS = 2
/** Smallest visual weight of a segment (fraction of the whole bar) so short events stay visible. */
const MIN_SEGMENT_FRACTION = 0.06

const COLOR_UP = '#059669'
const COLOR_DOWN = '#b91c1c'
const COLOR_MAINTENANCE = '#0369a1'
const COLOR_NO_DATA = 'var(--uf-bar-nodata, #e9ecef)'

const SEGMENT_COLOR = {
  up: COLOR_UP,
  down: COLOR_DOWN,
  maintenance: COLOR_MAINTENANCE,
  nodata: COLOR_NO_DATA,
} as const

type SegmentKind = keyof typeof SEGMENT_COLOR

type DaySegment = { kind: SegmentKind; weight: number }

type DayBar = {
  /** Epoch seconds of the day start */
  start: number
  /** Uptime percentage of the day, NaN when there is nothing to calculate from */
  percent: number
  downTime: number
  maintenanceTime: number
  /** CSS background drawing the stacked segments (top = earliest part of the day) */
  background: string
}

/** An empty maintenance monitor list means "all monitors" (site-wide). */
function coversMonitor(m: MaintenanceRow, monitorId: string): boolean {
  const ids = m.monitorIds || []
  return ids.length === 0 || ids.includes(monitorId)
}

function inMaintenance(maintenances: MaintenanceRow[], t: number): boolean {
  for (const m of maintenances) {
    const end = m.end == null ? Infinity : m.end
    if (m.start <= t && t < end) return true
  }
  return false
}

function inIncident(incidents: IncidentRecord[], t: number): boolean {
  for (const inc of incidents) {
    const end = inc.end == null ? Infinity : inc.end
    if (inc.start[0] <= t && t < end) return true
  }
  return false
}

function buildDays(
  monitor: PublicMonitorTarget,
  state: MonitorState,
  maintenances: MaintenanceRow[],
  now: number
): DayBar[] {
  const incidents = state.incident[monitor.id] || []
  // The first incident record is the "dummy" one the worker keeps at the start of
  // the 90 day window, so it also tells us when monitoring started.
  const monitoredFrom = incidents.length > 0 ? incidents[0].start[0] : now
  const relevantMaintenances = maintenances.filter((m) => coversMonitor(m, monitor.id))

  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  const todayStartSec = Math.round(todayStart.getTime() / 1000)

  const days: DayBar[] = []

  for (let i = BAR_COUNT - 1; i >= 0; i--) {
    const dayStart = todayStartSec - i * DAY_LEN
    const dayEnd = dayStart + DAY_LEN
    const winEnd = Math.min(dayEnd, now)

    if (winEnd <= dayStart) {
      days.push({
        start: dayStart,
        percent: NaN,
        downTime: 0,
        maintenanceTime: 0,
        background: SEGMENT_COLOR.nodata,
      })
      continue
    }

    // Split the day at every boundary where the state can change.
    const points: number[] = [dayStart, winEnd]
    const push = (t: number) => {
      if (t > dayStart && t < winEnd) points.push(t)
    }
    push(monitoredFrom)
    for (const inc of incidents) {
      push(inc.start[0])
      if (inc.end != null) push(inc.end)
    }
    for (const m of relevantMaintenances) {
      push(m.start)
      if (m.end != null) push(m.end)
    }
    points.sort((a, b) => a - b)

    let upTime = 0
    let downTime = 0
    let maintenanceTime = 0
    const raw: { kind: SegmentKind; duration: number }[] = []

    for (let j = 0; j < points.length - 1; j++) {
      const a = points[j]
      const b = points[j + 1]
      const duration = b - a
      if (duration <= 0) continue

      let kind: SegmentKind
      if (a < monitoredFrom) {
        kind = 'nodata'
      } else if (inMaintenance(relevantMaintenances, a)) {
        kind = 'maintenance'
      } else if (inIncident(incidents, a)) {
        kind = 'down'
      } else {
        kind = 'up'
      }

      if (kind === 'down') downTime += duration
      else if (kind === 'maintenance') maintenanceTime += duration
      else if (kind === 'up') upTime += duration

      const last = raw[raw.length - 1]
      if (last && last.kind === kind) last.duration += duration
      else raw.push({ kind, duration })
    }

    const available = upTime + downTime
    let percent: number
    if (available > 0) {
      percent = ((available - downTime) / available) * 100
    } else {
      percent = maintenanceTime > 0 ? 100 : NaN
    }

    const total = raw.reduce((sum, s) => sum + s.duration, 0) || 1
    const floor = total * MIN_SEGMENT_FRACTION
    const segments: DaySegment[] = raw.map((s) => ({
      kind: s.kind,
      weight: Math.max(s.duration, floor),
    }))
    const visible = segments.length > 0 ? segments : [{ kind: 'nodata' as SegmentKind, weight: 1 }]

    // One div per bar: draw every segment as a gradient stop instead of a child div.
    const totalWeight = visible.reduce((sum, s) => sum + s.weight, 0)
    let acc = 0
    const stops: string[] = []
    for (const segment of visible) {
      const from = (acc / totalWeight) * 100
      acc += segment.weight
      const to = (acc / totalWeight) * 100
      stops.push(`${SEGMENT_COLOR[segment.kind]} ${from.toFixed(3)}% ${to.toFixed(3)}%`)
    }

    days.push({
      start: dayStart,
      percent,
      downTime,
      maintenanceTime,
      background: `linear-gradient(to bottom, ${stops.join(', ')})`,
    })
  }

  return days
}

/** Collect human readable reasons of all incidents overlapping the given day. */
function collectReasons(
  incidents: IncidentRecord[],
  dayStart: number,
  dayEnd: number,
  now: number
): string[] {
  const reasons: string[] = []
  const overlap = (x1: number, x2: number, y1: number, y2: number) =>
    Math.max(0, Math.min(x2, y2) - Math.max(x1, y1))

  for (const incident of incidents) {
    const incidentStart = incident.start[0]
    const incidentEnd = incident.end ?? now
    if (overlap(dayStart, dayEnd, incidentStart, incidentEnd) <= 0) continue

    for (let i = 0; i < incident.error.length; i++) {
      let partStart = incident.start[i]
      let partEnd =
        i === incident.error.length - 1 ? incident.end ?? now : incident.start[i + 1]
      partStart = Math.max(partStart, dayStart)
      partEnd = Math.min(partEnd, dayEnd)
      if (overlap(dayStart, dayEnd, partStart, partEnd) <= 0) continue

      const startStr = new Date(partStart * 1000).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
      const endStr = new Date(partEnd * 1000).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
      reasons.push(`[${startStr}-${endStr}] ${incident.error[i]}`)
    }
  }

  return reasons
}

function DetailBar({
  monitor,
  state,
  maintenances = [],
}: {
  monitor: PublicMonitorTarget
  state: MonitorState
  maintenances?: MaintenanceRow[]
}) {
  const { t } = useTranslation('common')
  const [hover, setHover] = useState<{ index: number; left: number } | null>(null)
  const [modalOpened, setModalOpened] = useState(false)
  const [modalTitle, setModalTitle] = useState('')
  const [modalReasons, setModalReasons] = useState<string[]>([])
  const containerRef = useRef<HTMLDivElement>(null)

  const now = state.lastUpdate || Math.round(Date.now() / 1000)
  const days = useMemo(
    () => buildDays(monitor, state, maintenances, now),
    [monitor, state, maintenances, now]
  )

  const dayFromEvent = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest?.('[data-day]') as HTMLElement | null
    if (!target) return null
    const index = Number(target.dataset.day)
    if (!Number.isInteger(index) || index < 0 || index >= days.length) return null
    return { target, index }
  }

  const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    const hit = dayFromEvent(event)
    if (!hit) {
      if (hover) setHover(null)
      return
    }
    const { target, index } = hit
    const width = containerRef.current?.clientWidth ?? 0
    const half = 110
    let left = target.offsetLeft + target.offsetWidth / 2
    if (width > 0) left = Math.min(Math.max(left, half), Math.max(half, width - half))
    setHover((prev) => (prev && prev.index === index && prev.left === left ? prev : { index, left }))
  }

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const hit = dayFromEvent(event)
    if (!hit) return
    const day = days[hit.index]
    if (!day || day.downTime <= 0) return

    setModalTitle(
      t('incidents at', {
        name: monitor.name,
        date: new Date(day.start * 1000).toLocaleDateString(),
      })
    )
    setModalReasons(
      collectReasons(state.incident[monitor.id] || [], day.start, day.start + DAY_LEN, now)
    )
    setModalOpened(true)
  }

  const renderTooltip = (day: DayBar) => {
    if (Number.isNaN(day.percent)) return t('No Data')
    return (
      <>
        <div>
          {t('percent at date', {
            percent: day.percent.toPrecision(4),
            date: new Date(day.start * 1000).toLocaleDateString(),
          })}
        </div>
        {day.downTime > 0 && (
          <div>
            {t('Down for', {
              duration: moment.preciseDiff(moment(0), moment(day.downTime * 1000)),
            })}
          </div>
        )}
        {day.maintenanceTime > 0 && (
          <div>
            {t('Maintenance for', {
              duration: moment.preciseDiff(moment(0), moment(day.maintenanceTime * 1000)),
            })}
          </div>
        )}
      </>
    )
  }

  return (
    <>
      <Modal
        opened={modalOpened}
        onClose={() => setModalOpened(false)}
        title={modalTitle}
        size={'40em'}
      >
        {modalReasons.map((reason, index) => (
          <div key={index}>{reason}</div>
        ))}
      </Modal>
      <Box
        visibleFrom="540"
        ref={containerRef}
        style={{
          position: 'relative',
          marginTop: '10px',
          marginBottom: '5px',
        }}
      >
        <Box
          style={{
            display: 'flex',
            flexWrap: 'nowrap',
            justifyContent: 'flex-end',
            gap: '3px',
            height: `${BAR_HEIGHT}px`,
            overflow: 'hidden',
          }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHover(null)}
          onClick={handleClick}
        >
          {days.map((day, index) => (
            <div
              key={day.start}
              data-day={index}
              style={{
                flex: '1 1 0',
                minWidth: '4px',
                height: '100%',
                borderRadius: `${BAR_RADIUS}px`,
                background: day.background,
                cursor: day.downTime > 0 ? 'pointer' : 'default',
              }}
            />
          ))}
        </Box>

        {hover && (
          <div
            style={{
              position: 'absolute',
              left: `${hover.left}px`,
              bottom: `calc(100% + 4px)`,
              transform: 'translateX(-50%)',
              zIndex: 300,
              pointerEvents: 'none',
              padding: '6px 10px',
              borderRadius: '4px',
              background: 'var(--mantine-color-dark-9)',
              color: 'var(--mantine-color-white)',
              fontSize: '12px',
              lineHeight: 1.5,
              whiteSpace: 'nowrap',
              boxShadow: 'var(--mantine-shadow-sm)',
            }}
          >
            {renderTooltip(days[hover.index])}
          </div>
        )}
      </Box>
    </>
  )
}

export default DetailBar
