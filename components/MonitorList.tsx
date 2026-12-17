import { MonitorState, PublicMonitorTarget } from '@/types/config'
import { Accordion, Badge, Box, Card, Center, Group, Text } from '@mantine/core'
import MonitorDetail from './MonitorDetail'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { GroupDef, MaintenanceRow, PageSettings } from '@/types/db'
import { getGroupAccent, getGroupIconComponent } from './GroupIcon'

function countDownCount(state: MonitorState, ids: string[]) {
  let downCount = 0
  for (let id of ids) {
    if (state.incident[id] === undefined || state.incident[id].length === 0) {
      continue
    }

    if (state.incident[id].slice(-1)[0].end === null) {
      downCount++
    }
  }
  return downCount
}

export default function MonitorList({
  monitors,
  state,
  groups,
  page,
  maintenanceMonitorIds,
  maintenances = [],
}: {
  monitors: PublicMonitorTarget[]
  state: MonitorState
  groups: GroupDef[]
  page: PageSettings
  maintenanceMonitorIds: string[]
  maintenances?: MaintenanceRow[]
}) {
  const { t } = useTranslation('common')
  const orderedGroups = useMemo(
    () => [...(groups || [])].sort((a, b) => a.order - b.order),
    [groups]
  )
  const groupedMonitor = orderedGroups.length > 0
  const groupKeys = useMemo(() => orderedGroups.map((g) => g.key), [orderedGroups])

  // Load expanded groups from localStorage, dropping keys that no longer exist
  const [expandedGroups, setExpandedGroups] = useState<string[]>(() => {
    if (typeof window === 'undefined') return groupKeys
    try {
      const saved = window.localStorage.getItem('expandedGroups')
      if (!saved) return groupKeys
      const parsed = JSON.parse(saved)
      if (!Array.isArray(parsed)) return groupKeys
      return parsed.filter((key: unknown): key is string =>
        typeof key === 'string' && groupKeys.includes(key)
      )
    } catch {
      return groupKeys
    }
  })
  useEffect(() => {
    localStorage.setItem('expandedGroups', JSON.stringify(expandedGroups))
  }, [expandedGroups])

  const monitorsByGroup = useMemo(() => {
    const map = new Map<string, PublicMonitorTarget[]>()
    for (const g of orderedGroups) map.set(g.key, [])
    const known = new Set(groupKeys)
    const ungrouped: PublicMonitorTarget[] = []
    for (const monitor of monitors) {
      const key = monitor.groupKey
      if (key && known.has(key)) {
        map.get(key)!.push(monitor)
      } else {
        ungrouped.push(monitor)
      }
    }
    return { map, ungrouped }
  }, [monitors, orderedGroups, groupKeys])

  let content

  if (groupedMonitor) {
    const renderGroup = (
      key: string,
      name: string,
      icon: string | null,
      groupMonitors: PublicMonitorTarget[]
    ) => {
      const ids = groupMonitors.map((m) => m.id)
      const downCount = countDownCount(state, ids)
      const upCount = ids.length - downCount
      const Icon = getGroupIconComponent(icon)
      const accent = getGroupAccent(icon)

      return (
        <Accordion.Item key={key} value={key}>
          <Accordion.Control>
            <Group justify="space-between" wrap="nowrap" gap="xs">
              <Group gap="xs" wrap="nowrap" style={{ overflow: 'hidden' }}>
                <Box
                  style={{
                    color: accent,
                    display: 'inline-flex',
                    flexShrink: 0,
                    alignItems: 'center',
                  }}
                >
                  <Icon style={{ width: '1.05em', height: '1.05em' }} />
                </Box>
                <Text fw={600} style={{ whiteSpace: 'nowrap' }}>
                  {name}
                </Text>
              </Group>

              <Badge
                variant={upCount === 0 && ids.length > 0 ? 'filled' : 'light'}
                color={downCount === 0 ? 'green' : upCount === 0 ? 'red' : 'orange'}
                size="sm"
                radius="xl"
                fw={600}
              >
                {upCount}/{ids.length} {t('Operational')}
              </Badge>
            </Group>
          </Accordion.Control>
          <Accordion.Panel>
            {groupMonitors.map((monitor) => (
              <div key={monitor.id}>
                <Card.Section ml="xs" mr="xs">
                  <MonitorDetail
                    monitor={monitor}
                    state={state}
                    page={page}
                    maintenanceMonitorIds={maintenanceMonitorIds}
                    maintenances={maintenances}
                  />
                </Card.Section>
              </div>
            ))}
          </Accordion.Panel>
        </Accordion.Item>
      )
    }

    content = (
      <Accordion
        multiple
        defaultValue={groupKeys}
        variant="separated"
        value={expandedGroups}
        onChange={(values) => setExpandedGroups(values)}
        chevronPosition="right"
        styles={{
          item: { border: 'none' },
          control: { borderRadius: '10px' },
          chevron: { color: '#adb5bd' },
        }}
      >
        {orderedGroups.map((g) =>
          renderGroup(g.key, g.name, g.icon ?? null, monitorsByGroup.map.get(g.key) ?? [])
        )}
        {monitorsByGroup.ungrouped.length > 0 &&
          renderGroup('__ungrouped__', t('Other'), 'folder', monitorsByGroup.ungrouped)}
      </Accordion>
    )
  } else {
    // Ungrouped monitors
    content = monitors.map((monitor) => (
      <div key={monitor.id}>
        <Card.Section ml="xs" mr="xs">
          <MonitorDetail
            monitor={monitor}
            state={state}
            page={page}
            maintenanceMonitorIds={maintenanceMonitorIds}
            maintenances={maintenances}
          />
        </Card.Section>
      </div>
    ))
  }

  return (
    <Center>
      <Card
        shadow="sm"
        padding="lg"
        radius="md"
        ml="md"
        mr="md"
        mt="xl"
        withBorder={!groupedMonitor}
        style={{ width: groupedMonitor ? '897px' : '865px' }}
      >
        {content}
      </Card>
    </Center>
  )
}
