import { MonitorState, MonitorTarget } from '@/types/config'
import { Accordion, Badge, Box, Card, Center, Group, Text } from '@mantine/core'
import MonitorDetail from './MonitorDetail'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { GroupDef, PageSettings } from '@/types/db'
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
}: {
  monitors: MonitorTarget[]
  state: MonitorState
  groups: GroupDef[]
  page: PageSettings
  maintenanceMonitorIds: string[]
}) {
  const { t } = useTranslation('common')
  const orderedGroups = [...(groups || [])].sort((a, b) => a.order - b.order)
  const groupedMonitor = orderedGroups.length > 0
  const groupKeys = orderedGroups.map((g) => g.key)
  let content

  // Load expanded groups from localStorage, dropping keys that no longer exist
  const savedExpandedGroups = localStorage.getItem('expandedGroups')
  const expandedInitial = savedExpandedGroups
    ? (JSON.parse(savedExpandedGroups) as string[]).filter((k) => groupKeys.includes(k))
    : groupKeys
  const [expandedGroups, setExpandedGroups] = useState<string[]>(expandedInitial)
  useEffect(() => {
    localStorage.setItem('expandedGroups', JSON.stringify(expandedGroups))
  }, [expandedGroups])

  if (groupedMonitor) {
    const idsByGroup = new Map<string, string[]>()
    for (const g of orderedGroups) {
      idsByGroup.set(
        g.key,
        monitors.filter((m) => m.groupKey === g.key).map((m) => m.id)
      )
    }
    const assigned = new Set(Array.from(idsByGroup.values()).flat())
    const ungroupedIds = monitors.filter((m) => !assigned.has(m.id)).map((m) => m.id)

    const renderGroup = (
      key: string,
      name: string,
      icon: string | null,
      ids: string[]
    ) => {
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
            {monitors
              .filter((monitor) => ids.includes(monitor.id))
              .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
              .map((monitor) => (
                <div key={monitor.id}>
                  <Card.Section ml="xs" mr="xs">
                    <MonitorDetail
                      monitor={monitor}
                      state={state}
                      page={page}
                      maintenanceMonitorIds={maintenanceMonitorIds}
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
          renderGroup(g.key, g.name, g.icon ?? null, idsByGroup.get(g.key) ?? [])
        )}
        {ungroupedIds.length > 0 &&
          renderGroup('__ungrouped__', t('Other'), 'folder', ungroupedIds)}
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
