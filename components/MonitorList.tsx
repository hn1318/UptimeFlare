import { MonitorState, MonitorTarget } from '@/types/config'
import { Accordion, Badge, Box, Card, Center, Group, Text } from '@mantine/core'
import { IconLock, IconGlobe, IconFolder } from '@tabler/icons-react'
import MonitorDetail from './MonitorDetail'
import { pageConfig } from '@/uptime.config'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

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

// Map a group name to a representative icon (falls back gracefully to a folder icon)
function getGroupIcon(groupName: string) {
  const lower = groupName.toLowerCase()
  if (lower.includes('public') || lower.includes('pub')) {
    return <IconGlobe style={{ width: '1.05em', height: '1.05em' }} />
  }
  if (lower.includes('private') || lower.includes('priv')) {
    return <IconLock style={{ width: '1.05em', height: '1.05em' }} />
  }
  return <IconFolder style={{ width: '1.05em', height: '1.05em' }} />
}

function getGroupAccent(groupName: string) {
  const lower = groupName.toLowerCase()
  if (lower.includes('public') || lower.includes('pub')) {
    return '#0b7285'
  }
  if (lower.includes('private') || lower.includes('priv')) {
    return '#5f3dc4'
  }
  return '#495057'
}

// Strip a leading emoji/decoration from a group name, e.g. "🔒 Private" -> "Private"
function stripGroupDecoration(groupName: string) {
  return groupName.replace(/^[^\u4e00-\u9fa5\w]+\s*/, '')
}

// Use the translated label for the well-known public/private groups,
// any other custom group name is displayed as-is
function getGroupLabel(groupName: string, t: (key: string) => string) {
  const stripped = stripGroupDecoration(groupName)
  const lower = stripped.toLowerCase()
  if (lower === 'public') return t('Public')
  if (lower === 'private') return t('Private')
  return stripped
}

export default function MonitorList({
  monitors,
  state,
}: {
  monitors: MonitorTarget[]
  state: MonitorState
}) {
  const { t } = useTranslation('common')
  const group = pageConfig.group
  const groupedMonitor = group && Object.keys(group).length > 0
  let content

  // Load expanded groups from localStorage
  const savedExpandedGroups = localStorage.getItem('expandedGroups')
  const expandedInitial = savedExpandedGroups
    ? JSON.parse(savedExpandedGroups)
    : Object.keys(group || {})
  const [expandedGroups, setExpandedGroups] = useState<string[]>(expandedInitial)
  useEffect(() => {
    localStorage.setItem('expandedGroups', JSON.stringify(expandedGroups))
  }, [expandedGroups])

  if (groupedMonitor) {
    // Grouped monitors
    content = (
      <Accordion
        multiple
        defaultValue={Object.keys(group)}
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
        {Object.keys(group).map((groupName) => {
          const ids = group[groupName]
          const downCount = countDownCount(state, ids)
          const upCount = ids.length - downCount
          const groupAccent = getGroupAccent(groupName)

          return (
            <Accordion.Item key={groupName} value={groupName}>
              <Accordion.Control>
                <Group justify="space-between" wrap="nowrap" gap="xs">
                  <Group gap="xs" wrap="nowrap" style={{ overflow: 'hidden' }}>
                    <Box
                      style={{
                        color: groupAccent,
                        display: 'inline-flex',
                        flexShrink: 0,
                        alignItems: 'center',
                      }}
                    >
                      {getGroupIcon(groupName)}
                    </Box>
                    <Text fw={600} style={{ whiteSpace: 'nowrap' }}>
                      {getGroupLabel(groupName, t)}
                    </Text>
                  </Group>

                  {downCount === 0 ? (
                    <Badge variant="light" color="green" size="sm" radius="xl" fw={600}>
                      {upCount}/{ids.length} {t('Operational')}
                    </Badge>
                  ) : upCount === 0 ? (
                    <Badge variant="filled" color="red" size="sm" radius="xl" fw={600}>
                      0/{ids.length} {t('Operational')}
                    </Badge>
                  ) : (
                    <Badge variant="light" color="orange" size="sm" radius="xl" fw={600}>
                      {upCount}/{ids.length} {t('Operational')}
                    </Badge>
                  )}
                </Group>
              </Accordion.Control>
              <Accordion.Panel>
                {monitors
                  .filter((monitor) => ids.includes(monitor.id))
                  .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
                  .map((monitor) => (
                    <div key={monitor.id}>
                      <Card.Section ml="xs" mr="xs">
                        <MonitorDetail monitor={monitor} state={state} />
                      </Card.Section>
                    </div>
                  ))}
              </Accordion.Panel>
            </Accordion.Item>
          )
        })}
      </Accordion>
    )
  } else {
    // Ungrouped monitors
    content = monitors.map((monitor) => (
      <div key={monitor.id}>
        <Card.Section ml="xs" mr="xs">
          <MonitorDetail monitor={monitor} state={state} />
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
