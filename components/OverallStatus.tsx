import { Center, Container, Title, Collapse } from '@mantine/core'
import { IconCircleCheck, IconAlertCircle } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import MaintenanceAlert from './MaintenanceAlert'
import { useTranslation } from 'react-i18next'
import type { MaintenanceRow, PageSettings } from '@/types/db'
import { deriveMaintenanceStatus } from '@/util/maintenance'

function useWindowVisibility() {
  const [isVisible, setIsVisible] = useState(true)
  useEffect(() => {
    const handleVisibilityChange = () => setIsVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [])
  return isVisible
}

export default function OverallStatus({
  state,
  maintenances,
  monitorNames,
  page,
  grouped,
  description,
}: {
  state: { overallUp: number; overallDown: number; lastUpdate: number }
  maintenances: MaintenanceRow[]
  monitorNames: Record<string, string>
  page: PageSettings
  grouped: boolean
  description?: string
}) {
  const { t } = useTranslation('common')
  const groupedMonitor = grouped

  let statusString = ''
  let icon = <IconAlertCircle style={{ width: 64, height: 64, color: '#b91c1c' }} />
  if (state.overallUp === 0 && state.overallDown === 0) {
    statusString = t('No data yet')
  } else if (state.overallUp === 0) {
    statusString = t('All systems not operational')
  } else if (state.overallDown === 0) {
    statusString = t('All systems operational')
    icon = <IconCircleCheck style={{ width: 64, height: 64, color: '#059669' }} />
  } else {
    statusString = t('Some systems not operational', {
      down: state.overallDown,
      total: state.overallUp + state.overallDown,
    })
  }

  const [openTime] = useState(Math.round(Date.now() / 1000))
  const [currentTime, setCurrentTime] = useState(Math.round(Date.now() / 1000))
  const isWindowVisible = useWindowVisibility()
  const [expandUpcoming, setExpandUpcoming] = useState(false)

  useEffect(() => {
    const interval = setInterval(() => {
      if (!isWindowVisible) return
      if (currentTime - state.lastUpdate > 300 && currentTime - openTime > 30) {
        window.location.reload()
      }
      setCurrentTime(Math.round(Date.now() / 1000))
    }, 1000)
    return () => clearInterval(interval)
  })

  const nowSec = Math.round(Date.now() / 1000)
  const activeMaintenances = maintenances.filter(
    (m) => deriveMaintenanceStatus(m, nowSec) === 'INPROGRESS'
  )
  const upcomingMaintenances = maintenances.filter(
    (m) => deriveMaintenanceStatus(m, nowSec) === 'NOTSTARTEDYET'
  )
  const upcomingColor = page.maintenances?.upcomingColor ?? 'gray'
  const namesOf = (m: MaintenanceRow) =>
    (m.monitorIds || []).map((id) => monitorNames[id] ?? id)

  return (
    <Container size="md" mt="xl">
      <Center>{icon}</Center>
      <Title mt="sm" style={{ textAlign: 'center' }} order={1}>
        {statusString}
      </Title>
      {description && (
        <Title mt="xs" style={{ textAlign: 'center', color: '#70778c' }} order={5}>
          {description}
        </Title>
      )}
      <Title mt="sm" style={{ textAlign: 'center', color: '#70778c' }} order={5}>
        {t('Last updated on', {
          date: new Date(state.lastUpdate * 1000).toLocaleString(),
          seconds: currentTime - state.lastUpdate,
        })}
      </Title>

      {/* Upcoming Maintenance */}
      {upcomingMaintenances.length > 0 && (
        <>
          <Title mt="4px" style={{ textAlign: 'center', color: '#70778c' }} order={5}>
            {t('upcoming maintenance', { count: upcomingMaintenances.length })}{' '}
            <span
              style={{ textDecoration: 'underline', cursor: 'pointer' }}
              onClick={() => setExpandUpcoming(!expandUpcoming)}
            >
              {expandUpcoming ? t('Hide') : t('Show')}
            </span>
          </Title>

          <Collapse in={expandUpcoming}>
            {upcomingMaintenances.map((maintenance) => (
              <MaintenanceAlert
                key={`upcoming-${maintenance.id}`}
                maintenance={maintenance}
                monitorNames={namesOf(maintenance)}
                upcomingColor={upcomingColor}
                style={{ maxWidth: groupedMonitor ? '897px' : '865px' }}
                upcoming
              />
            ))}
          </Collapse>
        </>
      )}

      {/* Active Maintenance */}
      {activeMaintenances.map((maintenance) => (
        <MaintenanceAlert
          key={`active-${maintenance.id}`}
          maintenance={maintenance}
          monitorNames={namesOf(maintenance)}
          style={{ maxWidth: groupedMonitor ? '897px' : '865px' }}
        />
      ))}
    </Container>
  )
}
