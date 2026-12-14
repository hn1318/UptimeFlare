import { useState } from 'react'
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  Select,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import { IconAlertCircle, IconPlus, IconTrash } from '@tabler/icons-react'
import AdminLayout, { ErrorText } from '@/components/admin/AdminLayout'
import { api, useAdminAuth, useLoader } from '@/components/admin/api'
import { INCIDENT_STATUSES, type IncidentRow } from '@/types/db'

export const runtime = 'experimental-edge'

const STATUS_COLOR: Record<string, string> = {
  INVESTIGATING: 'red',
  IDENTIFIED: 'orange',
  MONITORING: 'yellow',
  RESOLVED: 'green',
}

export default function AdminIncidents() {
  const { user } = useAdminAuth()
  const readOnly = user?.role === 'viewer'
  const { data, loading, error, reload } = useLoader<{ incidents: IncidentRow[] }>(
    '/api/admin/incidents'
  )
  const monitors = useLoader<{ monitors: { id: string; name: string }[] }>('/api/admin/monitors')

  const [opened, setOpened] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [monitorId, setMonitorId] = useState<string | null>(null)
  const [status, setStatus] = useState<string>('INVESTIGATING')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const incidents = data?.incidents ?? []
  const monitorOptions = [
    { value: '', label: '（全站事件）' },
    ...(monitors.data?.monitors ?? []).map((m) => ({ value: m.id, label: m.name })),
  ]
  const monitorName = (id: string | null | undefined) =>
    (monitors.data?.monitors ?? []).find((m) => m.id === id)?.name ?? '全站'

  const create = async () => {
    setSaving(true)
    setFormError(null)
    try {
      await api.post('/api/admin/incidents', {
        title: title.trim(),
        body,
        monitorId: monitorId || null,
        status,
      })
      setOpened(false)
      setTitle('')
      setBody('')
      setMonitorId(null)
      await reload()
    } catch (e: any) {
      setFormError(e?.message || '创建失败')
    } finally {
      setSaving(false)
    }
  }

  const changeStatus = async (incident: IncidentRow, next: string) => {
    try {
      await api.put(`/api/admin/incidents?id=${incident.id}`, { status: next })
      await reload()
    } catch (e: any) {
      window.alert(e?.message || '更新失败')
    }
  }

  const remove = async (incident: IncidentRow) => {
    if (!window.confirm(`确定删除事件「${incident.title}」？`)) return
    try {
      await api.del(`/api/admin/incidents?id=${incident.id}`)
      await reload()
    } catch (e: any) {
      window.alert(e?.message || '删除失败')
    }
  }

  return (
    <AdminLayout title="事件">
      <Group justify="space-between">
        <Text c="dimmed" size="sm">
          自动事件由 Worker 在监控项离线/恢复时创建；你也可以手动创建事件并推进状态。
        </Text>
        <Button
          leftSection={<IconPlus size={16} />}
          onClick={() => {
            setFormError(null)
            setOpened(true)
          }}
          disabled={readOnly}
        >
          新建事件
        </Button>
      </Group>

      {error && (
        <Alert color="red" icon={<IconAlertCircle size={16} />}>
          {error}
        </Alert>
      )}

      {loading && !data ? (
        <Group justify="center" py="xl">
          <Loader />
        </Group>
      ) : (
        <Card shadow="xs" padding="md" radius="md" withBorder>
          <Table.ScrollContainer minWidth={720}>
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>标题</Table.Th>
                  <Table.Th>来源</Table.Th>
                  <Table.Th>监控项</Table.Th>
                  <Table.Th>状态</Table.Th>
                  <Table.Th>开始</Table.Th>
                  <Table.Th>操作</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {incidents.map((i) => (
                  <Table.Tr key={i.id}>
                    <Table.Td>
                      <Text size="sm" fw={500}>
                        {i.title}
                      </Text>
                      {i.body && (
                        <Text size="xs" c="dimmed" lineClamp={1}>
                          {i.body}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Badge variant="light" color={i.source === 'auto' ? 'blue' : 'gray'}>
                        {i.source === 'auto' ? '自动' : '手动'}
                      </Badge>
                    </Table.Td>
                    <Table.Td>{monitorName(i.monitorId)}</Table.Td>
                    <Table.Td>
                      <Select
                        size="xs"
                        data={INCIDENT_STATUSES}
                        value={i.status}
                        onChange={(v) => v && changeStatus(i, v)}
                        disabled={readOnly}
                        w={170}
                      />
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs">{new Date(i.startedAt * 1000).toLocaleString()}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Button
                        variant="subtle"
                        color="red"
                        size="compact-xs"
                        leftSection={<IconTrash size={14} />}
                        onClick={() => remove(i)}
                        disabled={readOnly}
                      >
                        删除
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                ))}
                {incidents.length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={6}>
                      <ErrorText>暂无事件。</ErrorText>
                    </Table.Td>
                  </Table.Tr>
                )}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Card>
      )}

      <Modal opened={opened} onClose={() => setOpened(false)} title="新建事件" size="lg">
        <Stack gap="sm">
          {formError && (
            <Alert color="red" icon={<IconAlertCircle size={16} />}>
              {formError}
            </Alert>
          )}
          <TextInput
            label="标题"
            required
            value={title}
            onChange={(e) => setTitle(e.currentTarget.value)}
          />
          <Group grow>
            <Select
              label="关联监控项"
              data={monitorOptions}
              value={monitorId ?? ''}
              onChange={(v) => setMonitorId(v || null)}
            />
            <Select
              label="状态"
              data={INCIDENT_STATUSES}
              value={status}
              onChange={(v) => setStatus(v || 'INVESTIGATING')}
            />
          </Group>
          <Textarea
            label="描述"
            autosize
            minRows={3}
            value={body}
            onChange={(e) => setBody(e.currentTarget.value)}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setOpened(false)}>
              取消
            </Button>
            <Button onClick={create} loading={saving} disabled={readOnly}>
              创建
            </Button>
          </Group>
        </Stack>
      </Modal>
    </AdminLayout>
  )
}
