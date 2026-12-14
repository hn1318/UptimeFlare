import { useEffect, useState } from 'react'
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Divider,
  Group,
  Loader,
  Modal,
  MultiSelect,
  NumberInput,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import { IconAlertCircle, IconPlus, IconSend, IconTrash } from '@tabler/icons-react'
import AdminLayout from '@/components/admin/AdminLayout'
import { api, useAdminAuth, useLoader } from '@/components/admin/api'
import type { NotificationChannel, NotificationSettings } from '@/types/db'

export const runtime = 'experimental-edge'

type FieldDef = {
  key: string
  label: string
  type?: 'text' | 'password' | 'textarea' | 'number'
  hint?: string
  placeholder?: string
}

const CHANNEL_LABEL: Record<string, string> = {
  serverchan: 'Server酱（Max / ³ / Turbo）',
  telegram: 'Telegram',
  bark: 'Bark',
  wecom: '企业微信机器人',
  dingtalk: '钉钉机器人',
  feishu: '飞书机器人',
  discord: 'Discord Webhook',
  slack: 'Slack Webhook',
  webhook: '自定义 Webhook',
}

const FIELDS: Record<string, FieldDef[]> = {
  serverchan: [
    {
      key: 'sendKey',
      label: 'SendKey',
      type: 'password',
      hint: '自动识别：scx-<uid>-<key> 为 Max，sctp<uid>t<key> 为 Server酱³，SCT<key> 为 Turbo',
      placeholder: 'scx-12345-abcdefghijklmnopqrstuvwx',
    },
  ],
  telegram: [
    { key: 'botToken', label: 'Bot Token', type: 'password', placeholder: '123456:ABC-DEF...' },
    { key: 'chatId', label: 'Chat ID', placeholder: '-1001234567890' },
    { key: 'apiBase', label: 'API 地址（可选）', placeholder: 'https://api.telegram.org' },
  ],
  bark: [
    { key: 'deviceKey', label: '设备 Key', type: 'password' },
    { key: 'serverUrl', label: '服务器地址（可选）', placeholder: 'https://api.day.app' },
    { key: 'group', label: '分组（可选）', placeholder: 'UptimeFlare' },
  ],
  wecom: [
    { key: 'webhookUrl', label: 'Webhook 地址', placeholder: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...' },
  ],
  dingtalk: [
    { key: 'webhookUrl', label: 'Webhook 地址', placeholder: 'https://oapi.dingtalk.com/robot/send?access_token=...' },
    { key: 'secret', label: '加签密钥（可选）', type: 'password', hint: '填写后自动计算 timestamp + sign' },
  ],
  feishu: [
    { key: 'webhookUrl', label: 'Webhook 地址', placeholder: 'https://open.feishu.cn/open-apis/bot/v2/hook/...' },
  ],
  discord: [{ key: 'webhookUrl', label: 'Webhook 地址', type: 'password' }],
  slack: [{ key: 'webhookUrl', label: 'Webhook 地址', type: 'password' }],
  webhook: [
    { key: 'url', label: 'URL', placeholder: 'https://example.com/hook' },
    {
      key: 'payloadType',
      label: '载荷类型',
      hint: 'json / x-www-form-urlencoded / param',
      placeholder: 'json',
    },
    { key: 'method', label: 'HTTP 方法（可选）', placeholder: 'POST' },
    {
      key: 'payload',
      label: '载荷模板（JSON）',
      type: 'textarea',
      hint: '其中的 $MSG 会被替换为通知内容',
      placeholder: '{"text":"$MSG"}',
    },
    { key: 'headers', label: '请求头（每行 Key: Value）', type: 'textarea' },
    { key: 'timeout', label: '超时（毫秒）', type: 'number' },
  ],
}

function newChannel(type: string, index: number): NotificationChannel {
  return {
    id: `${type}_${Date.now().toString(36)}_${index}`,
    name: CHANNEL_LABEL[type] ?? type,
    type: type as any,
    enabled: true,
    config: {},
  }
}

export default function AdminNotifications() {
  const { user } = useAdminAuth()
  const readOnly = user?.role === 'viewer'
  const loaded = useLoader<{ settings: NotificationSettings }>('/api/admin/notifications')
  const monitors = useLoader<{ monitors: { id: string; name: string }[] }>('/api/admin/monitors')

  const [settings, setSettings] = useState<NotificationSettings | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ color: string; text: string } | null>(null)

  const [opened, setOpened] = useState(false)
  const [editIndex, setEditIndex] = useState<number | null>(null)
  const [draft, setDraft] = useState<NotificationChannel | null>(null)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<string | null>(null)

  useEffect(() => {
    if (loaded.data?.settings) setSettings(loaded.data.settings)
  }, [loaded.data])

  const monitorOptions = (monitors.data?.monitors ?? []).map((m) => ({
    value: m.id,
    label: m.name,
  }))

  const save = async () => {
    if (!settings) return
    setSaving(true)
    setMessage(null)
    try {
      await api.put('/api/admin/notifications', settings)
      setMessage({ color: 'green', text: '已保存，Worker 将在下一次检测时使用新配置。' })
    } catch (e: any) {
      setMessage({ color: 'red', text: e?.message || '保存失败' })
    } finally {
      setSaving(false)
    }
  }

  const openAdd = () => {
    setEditIndex(null)
    setDraft(newChannel('serverchan', (settings?.channels.length ?? 0) + 1))
    setTestResult(null)
    setOpened(true)
  }

  const openEdit = (index: number) => {
    setEditIndex(index)
    setDraft(JSON.parse(JSON.stringify(settings!.channels[index])))
    setTestResult(null)
    setOpened(true)
  }

  const commitDraft = () => {
    if (!settings || !draft) return
    const channels = [...settings.channels]
    if (editIndex === null) channels.push(draft)
    else channels[editIndex] = draft
    setSettings({ ...settings, channels })
    setOpened(false)
  }

  const removeChannel = (index: number) => {
    if (!settings) return
    const channels = settings.channels.filter((_, i) => i !== index)
    setSettings({ ...settings, channels })
  }

  const testDraft = async () => {
    if (!draft) return
    setTesting(true)
    setTestResult(null)
    try {
      const res = await api.post('/api/admin/notifications', { channel: draft })
      const r = res.results?.[0]
      setTestResult(
        r?.ok ? `发送成功（HTTP ${r.status}）` : `发送失败：${r?.error || '未知错误'}`
      )
    } catch (e: any) {
      setTestResult(`发送失败：${e?.message || '请求异常'}`)
    } finally {
      setTesting(false)
    }
  }

  return (
    <AdminLayout title="通知渠道">
      <Text c="dimmed" size="sm">
        监控项离线/恢复时，会向所有「已启用」的渠道发送通知。Server酱 Max 使用{' '}
        <code>POST https://&lt;uid&gt;.max.ft07.com/v1/send</code> + Bearer 鉴权。
      </Text>

      {loaded.error && (
        <Alert color="red" icon={<IconAlertCircle size={16} />}>
          {loaded.error}
        </Alert>
      )}
      {message && <Alert color={message.color}>{message.text}</Alert>}

      {loaded.loading && !settings ? (
        <Group justify="center" py="xl">
          <Loader />
        </Group>
      ) : (
        settings && (
          <>
            <Card shadow="xs" padding="md" radius="md" withBorder>
              <Group justify="space-between" mb="sm">
                <Title order={5}>渠道列表</Title>
                <Button
                  size="xs"
                  leftSection={<IconPlus size={14} />}
                  onClick={openAdd}
                  disabled={readOnly}
                >
                  添加渠道
                </Button>
              </Group>

              <Stack gap="xs">
                {settings.channels.map((c, index) => (
                  <Card key={c.id} withBorder padding="sm" radius="sm">
                    <Group justify="space-between" wrap="wrap">
                      <Group gap="xs">
                        <Switch
                          checked={c.enabled}
                          onChange={(e) => {
                            const channels = [...settings.channels]
                            channels[index] = { ...c, enabled: e.currentTarget.checked }
                            setSettings({ ...settings, channels })
                          }}
                          disabled={readOnly}
                        />
                        <div>
                          <Text size="sm" fw={500}>
                            {c.name}
                          </Text>
                          <Text size="xs" c="dimmed">
                            {CHANNEL_LABEL[c.type] ?? c.type}
                          </Text>
                        </div>
                      </Group>
                      <Group gap={4}>
                        <Badge variant="light" color={c.enabled ? 'green' : 'gray'}>
                          {c.enabled ? '已启用' : '已停用'}
                        </Badge>
                        <Button variant="subtle" size="compact-xs" onClick={() => openEdit(index)}>
                          配置
                        </Button>
                        <Button
                          variant="subtle"
                          color="red"
                          size="compact-xs"
                          leftSection={<IconTrash size={14} />}
                          onClick={() => removeChannel(index)}
                          disabled={readOnly}
                        >
                          移除
                        </Button>
                      </Group>
                    </Group>
                  </Card>
                ))}
                {settings.channels.length === 0 && (
                  <Text c="dimmed" size="sm">
                    还没有通知渠道，点击「添加渠道」接入 Server酱、Telegram、企业微信等。
                  </Text>
                )}
              </Stack>
            </Card>

            <Card shadow="xs" padding="md" radius="md" withBorder>
              <Title order={5} mb="sm">
                全局设置
              </Title>
              <Stack gap="sm">
                <Group grow>
                  <TextInput
                    label="时区"
                    value={settings.timeZone}
                    onChange={(e) =>
                      setSettings({ ...settings, timeZone: e.currentTarget.value })
                    }
                    placeholder="Asia/Shanghai"
                  />
                  <NumberInput
                    label="宽限期（分钟）"
                    description="持续离线超过该时长才发送首次通知，留空则立即通知"
                    value={settings.gracePeriod ?? ''}
                    onChange={(v) =>
                      setSettings({
                        ...settings,
                        gracePeriod: v === '' ? undefined : Number(v),
                      })
                    }
                    min={0}
                    max={1440}
                  />
                </Group>
                <MultiSelect
                  label="不发送通知的监控项"
                  data={monitorOptions}
                  value={settings.skipNotificationIds}
                  onChange={(v) => setSettings({ ...settings, skipNotificationIds: v })}
                  searchable
                  clearable
                />
                <Checkbox
                  label="错误原因变化时不重复通知"
                  checked={!!settings.skipErrorChangeNotification}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      skipErrorChangeNotification: e.currentTarget.checked,
                    })
                  }
                />
              </Stack>
            </Card>

            <Group justify="flex-end">
              <Button onClick={save} loading={saving} disabled={readOnly}>
                保存通知设置
              </Button>
            </Group>
          </>
        )
      )}

      <Modal
        opened={opened}
        onClose={() => setOpened(false)}
        title={editIndex === null ? '添加通知渠道' : '配置通知渠道'}
        size="lg"
      >
        {draft && (
          <Stack gap="sm">
            <Group grow>
              <Select
                label="渠道类型"
                data={Object.entries(CHANNEL_LABEL).map(([value, label]) => ({ value, label }))}
                value={draft.type}
                onChange={(v) =>
                  v && setDraft({ ...draft, type: v as any, config: {} })
                }
              />
              <TextInput
                label="名称"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.currentTarget.value })}
              />
            </Group>

            <Divider label="渠道参数" labelPosition="left" />

            {(FIELDS[draft.type] ?? []).map((f) => {
              const value = draft.config?.[f.key]
              const common = {
                label: f.label,
                description: f.hint,
                placeholder: f.placeholder,
              }
              if (f.type === 'textarea') {
                return (
                  <Textarea
                    key={f.key}
                    {...common}
                    autosize
                    minRows={2}
                    value={typeof value === 'string' ? value : value ? JSON.stringify(value, null, 2) : ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        config: { ...draft.config, [f.key]: e.currentTarget.value },
                      })
                    }
                  />
                )
              }
              if (f.type === 'number') {
                return (
                  <NumberInput
                    key={f.key}
                    {...common}
                    value={value ?? ''}
                    onChange={(v) =>
                      setDraft({
                        ...draft,
                        config: { ...draft.config, [f.key]: v === '' ? undefined : Number(v) },
                      })
                    }
                  />
                )
              }
              return (
                <TextInput
                  key={f.key}
                  {...common}
                  type={f.type === 'password' ? 'password' : 'text'}
                  value={value ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      config: { ...draft.config, [f.key]: e.currentTarget.value },
                    })
                  }
                />
              )
            })}

            {draft.type === 'webhook' && (
              <Text size="xs" c="dimmed">
                载荷模板必须是合法 JSON，例如 <code>{'{"text":"$MSG"}'}</code>。
              </Text>
            )}

            {testResult && (
              <Alert color={testResult.includes('成功') ? 'green' : 'red'}>{testResult}</Alert>
            )}

            <Group justify="space-between">
              <Button
                variant="light"
                leftSection={<IconSend size={16} />}
                onClick={testDraft}
                loading={testing}
              >
                发送测试
              </Button>
              <Group>
                <Button variant="default" onClick={() => setOpened(false)}>
                  取消
                </Button>
                <Button onClick={commitDraft} disabled={readOnly}>
                  确定
                </Button>
              </Group>
            </Group>
          </Stack>
        )}
      </Modal>
    </AdminLayout>
  )
}
