import { useState } from 'react'
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  MultiSelect,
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
import { MAINTENANCE_STATUSES, type MaintenanceRow } from '@/types/db'

export const runtime = 'experimental-edge'

type Row = MaintenanceRow & { derivedStatus: string }

function toLocalInput(sec: number | null | undefined): string {
  if (!sec) return ''
  const d = new Date(sec * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`
}

const STATUS_COLOR: Record<string, string> = {
  NOTSTARTEDYET: 'gray',
  INPROGRESS: 'yellow',
  COMPLETED: 'green',
}

export default function AdminMaintenances() {
  const { user } = useAdminAuth()
  const readOnly = user?.role === 'viewer'
  const { data, loading, error, reload } = useLoader<{ maintenances: Row[] }>(
    '/api/admin/maintenances'
  )
  const monitors = useLoader<{ monitors: { id: string; name: string }[] }>('/api/admin/monitors')

  const [opened, setOpened] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [monitorIds, setMonitorIds] = useState<string[]>([])
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [color, setColor] = useState('')
  const [status, setStatus] = useState<string>('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const rows = data?.maintenances ?? []
  const monitorOptions = (monitors.data?.monitors ?? []).map((m) => ({
    value: m.id,
    label: m.name,
  }))

  const openCreate = () => {
    setEditingId(null)
    setTitle('')
    setBody('')
    setMonitorIds([])
    setStart(toLocalInput(Math.round(Date.now() / 1000) + 3600))
    setEnd('')
    setColor('')
    setStatus('')
    setFormError(null)
    setOpened(true)
  }

  const openEdit = (m: Row) => {
    setEditingId(m.id)
    setTitle(m.title)
    setBody(m.body)
    setMonitorIds(m.monitorIds || [])
    setStart(toLocalInput(m.start))
    setEnd(toLocalInput(m.end))
    setColor(m.color ?? '')
    setStatus(m.status ?? '')
    setFormError(null)
    setOpened(true)
  }

  const save = async () => {
    setSaving(true)
    setFormError(null)
    try {
      const payload = {
        title: title.trim(),
        body,
        monitorIds,
        start: start ? new Date(start).toISOString() : '',
        end: end ? new Date(end).toISOString() : null,
        color: color.trim() || null,
        status: status || null,
      }
      if (editingId) {
        await api.put(`/api/admin/maintenances?id=${editingId}`, payload)
      } else {
        await api.post('/api/admin/maintenances', payload)
      }
      setOpened(false)
      await reload()
    } catch (e: any) {
      setFormError(e?.message || '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (m: Row) => {
    if (!window.confirm(`确定删除维护计划「${m.title}」？`)) return
    try {
      await api.del(`/api/admin/maintenances?id=${m.id}`)
      await reload()
    } catch (e: any) {
      window.alert(e?.message || '删除失败')
    }
  }

  return (
    <AdminLayout title="维护计划">
      <Group justify="space-between">
        <Text c="dimmed" size="sm">
          维护进行中的监控项不会触发告警通知。状态默认按开始/结束时间自动推导，也可以手动指定。
        </Text>
        <Button leftSection={<IconPlus size={16} />} onClick={openCreate} disabled={readOnly}>
          新建维护计划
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
                  <Table.Th>状态</Table.Th>
                  <Table.Th>开始</Table.Th>
                  <Table.Th>结束</Table.Th>
                  <Table.Th>影响监控项</Table.Th>
                  <Table.Th>操作</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((m) => (
                  <Table.Tr key={m.id}>
                    <Table.Td>
                      <Text size="sm" fw={500}>
                        {m.title}
                      </Text>
                      {m.status && (
                        <Text size="xs" c="dimmed">
                          手动指定状态
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Badge color={STATUS_COLOR[m.derivedStatus] ?? 'gray'} variant="light">
                        {m.derivedStatus}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs">{new Date(m.start * 1000).toLocaleString()}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs">
                        {m.end ? new Date(m.end * 1000).toLocaleString() : '另行通知'}
                      </Text>
                    </Table.Td>
                    <Table.Td>{(m.monitorIds || []).length} 项</Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        <Button variant="subtle" size="compact-xs" onClick={() => openEdit(m)}>
                          编辑
                        </Button>
                        <Button
                          variant="subtle"
                          color="red"
                          size="compact-xs"
                          leftSection={<IconTrash size={14} />}
                          onClick={() => remove(m)}
                          disabled={readOnly}
                        >
                          删除
                        </Button>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
                {rows.length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={6}>
                      <ErrorText>暂无维护计划。</ErrorText>
                    </Table.Td>
                  </Table.Tr>
                )}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Card>
      )}

      <Modal
        opened={opened}
        onClose={() => setOpened(false)}
        title={editingId ? '编辑维护计划' : '新建维护计划'}
        size="lg"
      >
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
          <Textarea
            label="说明"
            autosize
            minRows={3}
            value={body}
            onChange={(e) => setBody(e.currentTarget.value)}
          />
          <MultiSelect
            label="影响的监控项"
            description="留空表示全站维护"
            data={monitorOptions}
            value={monitorIds}
            onChange={setMonitorIds}
            searchable
            clearable
          />
          <Group grow>
            <TextInput
              type="datetime-local"
              label="开始时间"
              required
              value={start}
              onChange={(e) => setStart(e.currentTarget.value)}
            />
            <TextInput
              type="datetime-local"
              label="结束时间"
              description="留空表示直到另行通知"
              value={end}
              onChange={(e) => setEnd(e.currentTarget.value)}
            />
          </Group>
          <Group grow>
            <TextInput
              label="颜色"
              placeholder="yellow"
              value={color}
              onChange={(e) => setColor(e.currentTarget.value)}
            />
            <Select
              label="状态"
              description="留空则按时间自动推导"
              data={[{ value: '', label: '自动' }, ...MAINTENANCE_STATUSES]}
              value={status}
              onChange={(v) => setStatus(v || '')}
            />
          </Group>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setOpened(false)}>
              取消
            </Button>
            <Button onClick={save} loading={saving} disabled={readOnly}>
              保存
            </Button>
          </Group>
        </Stack>
      </Modal>
    </AdminLayout>
  )
}
