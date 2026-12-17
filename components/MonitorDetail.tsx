import { Text, Tooltip } from '@mantine/core'
import { MonitorState, PublicMonitorTarget } from '@/types/config'
import { IconAlertCircle, IconAlertTriangle, IconCircleCheck } from '@tabler/icons-react'
import DetailChart from './DetailChart'
import DetailBar from './DetailBar'
import { getColor } from '@/util/color'
import { useTranslation } from 'react-i18next'
import { memo } from 'react'
import type { MaintenanceRow, PageSettings } from '@/types/db'

function MonitorDetail({
  monitor,
  state,
  page,
  maintenanceMonitorIds = [],
  maintenances = [],
}: {
  monitor: PublicMonitorTarget
  state: MonitorState
  page?: PageSettings
  maintenanceMonitorIds?: string[]
  maintenances?: MaintenanceRow[]
}) {
  const { t } = useTranslation('common')

  if (!state.latency[monitor.id] || !state.incident[monitor.id]) {
    return (
      <>
        <Text mt="sm" fw={700}>
          {monitor.name}
        </Text>
        <Text mt="sm" fw={700}>
          {t('No data available')}
        </Text>
      </>
    )
  }

  let statusIcon =
    state.incident[monitor.id].slice(-1)[0].end === null ? (
      <IconAlertCircle
        style={{ width: '1.25em', height: '1.25em', color: '#b91c1c', marginRight: '3px' }}
      />
    ) : (
      <IconCircleCheck
        style={{ width: '1.25em', height: '1.25em', color: '#059669', marginRight: '3px' }}
      />
    )

  // Hide the real status icon while the monitor is under maintenance
  if (maintenanceMonitorIds.includes(monitor.id)) {
    statusIcon = (
      <IconAlertTriangle
        style={{
          width: '1.25em',
          height: '1.25em',
          color: '#fab005',
          marginRight: '3px',
        }}
      />
    )
  }

  let totalTime = Date.now() / 1000 - state.incident[monitor.id][0].start[0]
  let downTime = 0
  for (let incident of state.incident[monitor.id]) {
    downTime += (incident.end ?? Date.now() / 1000) - incident.start[0]
  }

  const uptimePercent = (((totalTime - downTime) / totalTime) * 100).toPrecision(4)

  // Conditionally render monitor name with or without hyperlink based on statusPageLink
  const monitorNameElement = (
    <Text mt="sm" fw={700} style={{ display: 'inline-flex', alignItems: 'center' }}>
      {monitor.statusPageLink ? (
        <a
          href={monitor.statusPageLink}
          target="_blank"
          rel="noreferrer"
          style={{ display: 'inline-flex', alignItems: 'center', color: 'inherit' }}
        >
          {statusIcon} {monitor.name}
        </a>
      ) : (
        <>
          {statusIcon} {monitor.name}
        </>
      )}
    </Text>
  )

  const showUptimeBars = page?.showUptimeBars !== false
  const showLatencyChart = page?.showLatencyChart !== false && !monitor.hideLatencyChart
  const showOverallUptime = page?.showOverallUptime !== false

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        {monitor.tooltip ? (
          <Tooltip label={monitor.tooltip}>{monitorNameElement}</Tooltip>
        ) : (
          monitorNameElement
        )}

        {showOverallUptime && (
          <Text
            mt="sm"
            fw={700}
            style={{ display: 'inline', color: getColor(uptimePercent, true) }}
          >
            {t('Overall', { percent: uptimePercent })}
          </Text>
        )}
      </div>

      {showUptimeBars && <DetailBar monitor={monitor} state={state} maintenances={maintenances} />}
      {showLatencyChart && <DetailChart monitor={monitor} state={state} />}
    </>
  )
}

export default memo(MonitorDetail)
