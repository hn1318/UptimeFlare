import { useState } from 'react'
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Group,
  Loader,
  Modal,
  NumberInput,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import { IconAlertCircle, IconEdit, IconPlus, IconTrash } from '@tabler/icons-react'
import AdminLayout, { ErrorText } from '@/components/admin/AdminLayout'
import { api, useAdminAuth, useLoader } from '@/components/admin/api'
import type { MonitorRow } from '@/types/db'

export const runtime = 'experimental-edge'

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

type FormState = {
  id: string
  name: string
  method: string
  target: string
  groupKey: string | null
  sortOrder: number
  enabled: boolean
  tooltip: string
  statusPageLink: string
  hideLatencyChart: boolean
  expectedCodes: string
  timeout: number | ''
  headers: string
  body: string
  responseKeyword: string
  responseForbiddenKeyword: string
  checkProxy: string
  checkProxyFallback: boolean
}

const EMPTY: FormState = {
  id: '',
  name: '',
  method: 'GET',
  target: '',
  groupKey: null,
  sortOrder: 0,
  enabled: true,
  tooltip: '',
  statusPageLink: '',
  hideLatencyChart: false,
  expectedCodes: '',
  timeout: 10000,
  headers: '',
  body: '',
  responseKeyword: '',
  responseForbiddenKeyword: '',
  checkProxy: '',
  checkProxyFallback: false,
}

function toForm(m: MonitorRow): FormState {
  return {
    id: m.id,
    name: m.name,
    method: m.method,
    target: m.target,
    groupKey: m.groupKey ?? null,
    sortOrder: m.sortOrder,
    enabled: m.enabled,
    tooltip: m.tooltip ?? '',
    statusPageLink: m.statusPageLink ?? '',
    hideLatencyChart: m.hideLatencyChart,
    expectedCodes: (m.expectedCodes || []).join(', '),
    timeout: m.timeout ?? '',
    headers: m.headers
      ? Object.entries(m.headers)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\n')
      : '',
    body: m.body ?? '',
    responseKeyword: m.responseKeyword ?? '',
    responseForbiddenKeyword: m.responseForbiddenKeyword ?? '',
    checkProxy: m.checkProxy ?? '',
    checkProxyFallback: !!m.checkProxyFallback,
  }
}

function parseHeaders(text: string): Record<string, string> | null {
  const out: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const t = line.trim()
    if (!t) continue
    const idx = t.indexOf(':')
    if (idx <= 0) continue
    out[t.slice(0, idx).trim()] = t.slice(idx + 1).trim()
  }
  return Object.keys(out).length ? out : null
}

export default function AdminMonitors() {
  const { user } = useAdminAuth()
  const readOnly = user?.role === 'viewer'
  const { data, loading, error, reload } = useLoader<{ monitors: MonitorRow[] }>(
    '/api/admin/monitors'
  )
  const settings = useLoader<{ groups: { key: string; name: string }[] }>('/api/admin/settings')

  const [opened, setOpened] = useState(false)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const monitors = data?.monitors ?? []
  const groupOptions = [
    { value: '', label: '（未分组）' },
    ...(settings.data?.groups ?? []).map((g) => ({ value: g.key, label: g.name })),
  ]
  const groupName = (key: string | null | undefined) =>
    (settings.data?.groups ?? []).find((g) => g.key === key)?.name ?? '未分组'

  const openCreate = () => {
    setForm(EMPTY)
    setEditing(false)
    setFormError(null)
    setOpened(true)
  }

  const openEdit = (m: MonitorRow) => {
    setForm(toForm(m))
    setEditing(true)
    setFormError(null)
    setOpened(true)
  }

  const save = async () => {
    setSaving(true)
    setFormError(null)
    try {
      const payload = {
        id: editing ? form.id : form.id || undefined,
        name: form.name.trim(),
        method: form.method,
        target: form.target.trim(),
        groupKey: form.groupKey || null,
        sortOrder: Number(form.sortOrder) || 0,
        enabled: form.enabled,
        tooltip: form.tooltip.trim() || null,
        statusPageLink: form.statusPageLink.trim() || null,
        hideLatencyChart: form.hideLatencyChart,
        expectedCodes: form.expectedCodes
          ? form.expectedCodes
              .split(',')
              .map((s) => Number(s.trim()))
              .filter((n) => Number.isFinite(n))
          : null,
        timeout: form.timeout === '' ? null : Number(form.timeout),
        headers: parseHeaders(form.headers),
        body: form.body || null,
        responseKeyword: form.responseKeyword || null,
        responseForbiddenKeyword: form.responseForbiddenKeyword || null,
        checkProxy: form.checkProxy.trim() || null,
        checkProxyFallback: form.checkProxyFallback,
      }
      if (editing) {
        await api.put(`/api/admin/monitors?id=${encodeURIComponent(form.id)}`, payload)
      } else {
        await api.post('/api/admin/monitors', payload)
      }
      setOpened(false)
      await reload()
    } catch (e: any) {
      setFormError(e?.message || '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (m: MonitorRow) => {
    if (!window.confirm(`确定删除监控项「${m.name}」？历史状态数据会保留在数据库中。`)) return
    try {
      await api.del(`/api/admin/monitors?id=${encodeURIComponent(m.id)}`)
      await reload()
    } catch (e: any) {
      window.alert(e?.message || '删除失败')
    }
  }

  const toggleEnabled = async (m: MonitorRow) => {
    try {
      await api.put(`/api/admin/monitors?id=${encodeURIComponent(m.id)}`, {
        ...toForm(m),
        id: m.id,
        expectedCodes: m.expectedCodes,
        headers: m.headers,
        timeout: m.timeout,
        enabled: !m.enabled,
      })
      await reload()
    } catch (e: any) {
      window.alert(e?.message || '操作失败')
    }
  }

  return (
    <AdminLayout title="监控项">
      <Group justify="space-between">
        <Text c="dimmed" size="sm">
          在这里增删改监控项，保存后立即生效，无需再修改 <code>uptime.config.ts</code> 并重新发布。
        </Text>
        <Button leftSection={<IconPlus size={16} />} onClick={openCreate} disabled={readOnly}>
          新增监控项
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
          <Table.ScrollContainer minWidth={760}>
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>名称</Table.Th>
                  <Table.Th>分组</Table.Th>
                  <Table.Th>请求</Table.Th>
                  <Table.Th>可点击</Table.Th>
                  <Table.Th>启用</Table.Th>
                  <Table.Th>操作</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {monitors.map((m) => (
                  <Table.Tr key={m.id}>
                    <Table.Td>
                      <Text size="sm" fw={500}>
                        {m.name}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {m.id}
                      </Text>
                    </Table.Td>
                    <Table.Td>{groupName(m.groupKey)}</Table.Td>
                    <Table.Td>
                      <Text size="xs">
                        {m.method} {m.target}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Badge color={m.statusPageLink ? 'teal' : 'gray'} variant="light">
                        {m.statusPageLink ? '可跳转' : '不可跳转'}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Switch
                        checked={m.enabled}
                        onChange={() => toggleEnabled(m)}
                        disabled={readOnly}
                      />
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        <Button
                          variant="subtle"
                          size="compact-xs"
                          leftSection={<IconEdit size={14} />}
                          onClick={() => openEdit(m)}
                        >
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
                {monitors.length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={6}>
                      <ErrorText>还没有监控项，点击右上角「新增监控项」添加。</ErrorText>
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
        title={editing ? `编辑监控项：${form.id}` : '新增监控项'}
        size="lg"
      >
        <Stack gap="sm">
          {formError && (
            <Alert color="red" icon={<IconAlertCircle size={16} />}>
              {formError}
            </Alert>
          )}

          <Group grow>
            <TextInput
              label="名称"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.currentTarget.value })}
            />
            <TextInput
              label="ID"
              description={editing ? '创建后不可修改' : '留空则自动生成'}
              value={form.id}
              disabled={editing}
              onChange={(e) => setForm({ ...form, id: e.currentTarget.value })}
            />
          </Group>

          <Group grow>
            <Select
              label="请求方法"
              data={METHODS}
              value={form.method}
              onChange={(v) => setForm({ ...form, method: v || 'GET' })}
            />
            <TextInput
              label="检测地址"
              required
              placeholder="https://example.com"
              value={form.target}
              onChange={(e) => setForm({ ...form, target: e.currentTarget.value })}
            />
          </Group>

          <Group grow>
            <Select
              label="分组"
              data={groupOptions}
              value={form.groupKey ?? ''}
              onChange={(v) => setForm({ ...form, groupKey: v || null })}
            />
            <NumberInput
              label="排序权重"
              value={form.sortOrder}
              onChange={(v) => setForm({ ...form, sortOrder: Number(v) || 0 })}
            />
          </Group>

          <TextInput
            label="状态页跳转链接（statusPageLink）"
            description="填写后名称可点击跳转；留空则不可点击（建议归入 Private 组）"
            placeholder="https://example.com"
            value={form.statusPageLink}
            onChange={(e) => setForm({ ...form, statusPageLink: e.currentTarget.value })}
          />

          <TextInput
            label="提示信息（tooltip）"
            value={form.tooltip}
            onChange={(e) => setForm({ ...form, tooltip: e.currentTarget.value })}
          />

          <Group grow>
            <TextInput
              label="期望状态码"
              description="逗号分隔，留空默认 2xx"
              placeholder="200, 204"
              value={form.expectedCodes}
              onChange={(e) => setForm({ ...form, expectedCodes: e.currentTarget.value })}
            />
            <NumberInput
              label="超时（毫秒）"
              value={form.timeout}
              onChange={(v) => setForm({ ...form, timeout: v === '' ? '' : Number(v) })}
              min={1}
              max={120000}
            />
          </Group>

          <Textarea
            label="请求头"
            description="每行一个，格式为 Key: Value"
            autosize
            minRows={2}
            value={form.headers}
            onChange={(e) => setForm({ ...form, headers: e.currentTarget.value })}
          />

          <Textarea
            label="请求体"
            autosize
            minRows={2}
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.currentTarget.value })}
          />

          <Group grow>
            <TextInput
              label="响应必须包含"
              value={form.responseKeyword}
              onChange={(e) => setForm({ ...form, responseKeyword: e.currentTarget.value })}
            />
            <TextInput
              label="响应不得包含"
              value={form.responseForbiddenKeyword}
              onChange={(e) =>
                setForm({ ...form, responseForbiddenKeyword: e.currentTarget.value })
              }
            />
          </Group>

          <Group grow>
            <TextInput
              label="指定检测节点（checkProxy）"
              placeholder="留空则自动选择"
              value={form.checkProxy}
              onChange={(e) => setForm({ ...form, checkProxy: e.currentTarget.value })}
            />
            <Checkbox
              label="节点失败时回退到默认节点"
              mt="lg"
              checked={form.checkProxyFallback}
              onChange={(e) =>
                setForm({ ...form, checkProxyFallback: e.currentTarget.checked })
              }
            />
          </Group>

          <Group gap="lg">
            <Checkbox
              label="隐藏延迟图表"
              checked={form.hideLatencyChart}
              onChange={(e) => setForm({ ...form, hideLatencyChart: e.currentTarget.checked })}
            />
            <Checkbox
              label="启用检测"
              checked={form.enabled}
              onChange={(e) => setForm({ ...form, enabled: e.currentTarget.checked })}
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
