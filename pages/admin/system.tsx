import { useEffect, useState } from 'react'
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  NumberInput,
  PasswordInput,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import { IconAlertCircle, IconDownload, IconPlus, IconTrash, IconUpload } from '@tabler/icons-react'
import AdminLayout, { ErrorText } from '@/components/admin/AdminLayout'
import { api, useAdminAuth, useLoader } from '@/components/admin/api'
import type { PublicAdminUser, SecuritySettings, WorkerSettings } from '@/types/db'

export const runtime = 'experimental-edge'

export default function AdminSystem() {
  const { user } = useAdminAuth()
  const readOnly = user?.role === 'viewer'
  const settings = useLoader<{
    security: SecuritySettings
    worker: WorkerSettings
  }>('/api/admin/settings')
  const users = useLoader<{ users: PublicAdminUser[] }>('/api/admin/users')
  const audit = useLoader<{ entries: any[] }>('/api/admin/audit?limit=50')

  const [security, setSecurity] = useState<SecuritySettings | null>(null)
  const [worker, setWorker] = useState<WorkerSettings | null>(null)
  const [message, setMessage] = useState<{ color: string; text: string } | null>(null)

  // create user
  const [newUsername, setNewUsername] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState('admin')

  // change own password
  const [currentPassword, setCurrentPassword] = useState('')
  const [newOwnPassword, setNewOwnPassword] = useState('')

  // import
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')

  useEffect(() => {
    if (settings.data) {
      setSecurity(settings.data.security)
      setWorker(settings.data.worker)
    }
  }, [settings.data])

  const saveSecurity = async () => {
    if (!security) return
    setMessage(null)
    try {
      await api.put('/api/admin/settings?key=security', security)
      setMessage({ color: 'green', text: '安全设置已保存。' })
    } catch (e: any) {
      setMessage({ color: 'red', text: e?.message || '保存失败' })
    }
  }

  const saveWorker = async () => {
    if (!worker) return
    setMessage(null)
    try {
      await api.put('/api/admin/settings?key=worker', worker)
      setMessage({ color: 'green', text: '检测设置已保存。' })
    } catch (e: any) {
      setMessage({ color: 'red', text: e?.message || '保存失败' })
    }
  }

  const createUser = async () => {
    setMessage(null)
    try {
      await api.post('/api/admin/users', {
        username: newUsername.trim(),
        password: newPassword,
        role: newRole,
      })
      setNewUsername('')
      setNewPassword('')
      await users.reload()
      setMessage({ color: 'green', text: '账号已创建。' })
    } catch (e: any) {
      setMessage({ color: 'red', text: e?.message || '创建失败' })
    }
  }

  const changePassword = async () => {
    setMessage(null)
    try {
      await api.post('/api/admin/password', {
        currentPassword,
        newPassword: newOwnPassword,
      })
      setCurrentPassword('')
      setNewOwnPassword('')
      setMessage({ color: 'green', text: '密码已修改。' })
    } catch (e: any) {
      setMessage({ color: 'red', text: e?.message || '修改失败' })
    }
  }

  const removeUser = async (u: PublicAdminUser) => {
    if (!window.confirm(`确定删除账号「${u.username}」？`)) return
    try {
      await api.del(`/api/admin/users?id=${u.id}`)
      await users.reload()
    } catch (e: any) {
      window.alert(e?.message || '删除失败')
    }
  }

  const doImport = async () => {
    setMessage(null)
    try {
      const payload = JSON.parse(importText)
      await api.post('/api/admin/backup', payload)
      setImportOpen(false)
      setImportText('')
      setMessage({
        color: 'green',
        text: '导入完成（账号与安全设置不会被覆盖）。请刷新各页面确认。',
      })
      await users.reload()
    } catch (e: any) {
      setMessage({ color: 'red', text: e?.message || '导入失败，请检查 JSON 格式' })
    }
  }

  return (
    <AdminLayout title="账号与系统">
      {message && <Alert color={message.color}>{message.text}</Alert>}

      {/* ---- users ---- */}
      <Card shadow="xs" padding="md" radius="md" withBorder>
        <Title order={5} mb="sm">
          后台账号
        </Title>
        {users.loading && !users.data ? (
          <Loader size="sm" />
        ) : (
          <Table.ScrollContainer minWidth={560}>
            <Table striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>用户名</Table.Th>
                  <Table.Th>角色</Table.Th>
                  <Table.Th>状态</Table.Th>
                  <Table.Th>最近登录</Table.Th>
                  <Table.Th>操作</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {(users.data?.users ?? []).map((u) => (
                  <Table.Tr key={u.id}>
                    <Table.Td>{u.username}</Table.Td>
                    <Table.Td>
                      <Badge variant="light" color={u.role === 'admin' ? 'blue' : 'gray'}>
                        {u.role === 'admin' ? '管理员' : '只读'}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Badge variant="light" color={u.disabled ? 'red' : 'green'}>
                        {u.disabled ? '已禁用' : '正常'}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs">
                        {u.lastLoginAt
                          ? new Date(u.lastLoginAt * 1000).toLocaleString()
                          : '从未'}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Button
                        variant="subtle"
                        color="red"
                        size="compact-xs"
                        leftSection={<IconTrash size={14} />}
                        onClick={() => removeUser(u)}
                        disabled={readOnly || u.id === user?.id}
                      >
                        删除
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}

        <Stack gap="xs" mt="md">
          <Text fw={500} size="sm">
            新增账号
          </Text>
          <Group align="flex-end" wrap="wrap">
            <TextInput
              label="用户名"
              value={newUsername}
              onChange={(e) => setNewUsername(e.currentTarget.value)}
            />
            <PasswordInput
              label="密码"
              description="至少 8 位"
              value={newPassword}
              onChange={(e) => setNewPassword(e.currentTarget.value)}
            />
            <Select
              label="角色"
              data={[
                { value: 'admin', label: '管理员（可读写）' },
                { value: 'viewer', label: '只读' },
              ]}
              value={newRole}
              onChange={(v) => setNewRole(v || 'admin')}
            />
            <Button leftSection={<IconPlus size={16} />} onClick={createUser} disabled={readOnly}>
              创建
            </Button>
          </Group>
        </Stack>
      </Card>

      {/* ---- own password ---- */}
      <Card shadow="xs" padding="md" radius="md" withBorder>
        <Title order={5} mb="sm">
          修改当前账号密码
        </Title>
        <Group align="flex-end" wrap="wrap">
          <PasswordInput
            label="当前密码"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.currentTarget.value)}
          />
          <PasswordInput
            label="新密码"
            description="至少 8 位"
            value={newOwnPassword}
            onChange={(e) => setNewOwnPassword(e.currentTarget.value)}
          />
          <Button onClick={changePassword}>修改密码</Button>
        </Group>
      </Card>

      {/* ---- security ---- */}
      {security && (
        <Card shadow="xs" padding="md" radius="md" withBorder>
          <Title order={5} mb="sm">
            访问控制
          </Title>
          <Stack gap="sm">
            <PasswordInput
              label="状态页访问密码（HTTP Basic）"
              description="格式 用户名:密码；留空表示状态页公开"
              placeholder="admin:secret"
              value={security.statusPagePassword ?? ''}
              onChange={(e) =>
                setSecurity({
                  ...security,
                  statusPagePassword: e.currentTarget.value || null,
                })
              }
            />
            <NumberInput
              label="后台登录有效期（小时）"
              value={security.sessionTtlHours}
              onChange={(v) => setSecurity({ ...security, sessionTtlHours: Number(v) || 168 })}
              min={1}
              max={8760}
            />
            <Switch
              label="/summary.json 公开可访问"
              description="关闭后需要与状态页相同的 Basic 认证"
              checked={security.summaryPublic}
              onChange={(e) =>
                setSecurity({ ...security, summaryPublic: e.currentTarget.checked })
              }
            />
            <Group justify="flex-end">
              <Button onClick={saveSecurity} disabled={readOnly}>
                保存访问控制
              </Button>
            </Group>
          </Stack>
        </Card>
      )}

      {/* ---- worker ---- */}
      {worker && (
        <Card shadow="xs" padding="md" radius="md" withBorder>
          <Title order={5} mb="sm">
            检测与写入
          </Title>
          <Stack gap="sm">
            <NumberInput
              label="状态写入间隔（分钟）"
              description="状态未变化时，至少每隔该时长才写一次数据库；设为 0 表示每次都写"
              value={worker.kvWriteCooldownMinutes}
              onChange={(v) =>
                setWorker({ ...worker, kvWriteCooldownMinutes: Number(v) || 0 })
              }
              min={0}
              max={60}
            />
            <Group justify="flex-end">
              <Button onClick={saveWorker} disabled={readOnly}>
                保存检测设置
              </Button>
            </Group>
          </Stack>
        </Card>
      )}

      {/* ---- backup ---- */}
      <Card shadow="xs" padding="md" radius="md" withBorder>
        <Title order={5} mb="sm">
          备份与恢复
        </Title>
        <Text size="sm" c="dimmed" mb="sm">
          导出包含监控项、分组、页面设置、事件与维护计划。默认会抹掉通知渠道中的密钥。
        </Text>
        <Group>
          <Button
            component="a"
            href="/api/admin/backup"
            variant="default"
            leftSection={<IconDownload size={16} />}
          >
            导出配置
          </Button>
          <Button
            variant="default"
            leftSection={<IconUpload size={16} />}
            onClick={() => setImportOpen(true)}
            disabled={readOnly}
          >
            导入配置
          </Button>
        </Group>
      </Card>

      {/* ---- audit ---- */}
      <Card shadow="xs" padding="md" radius="md" withBorder>
        <Title order={5} mb="sm">
          操作日志
        </Title>
        {audit.loading && !audit.data ? (
          <Loader size="sm" />
        ) : (
          <Table.ScrollContainer minWidth={600}>
            <Table striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>时间</Table.Th>
                  <Table.Th>账号</Table.Th>
                  <Table.Th>操作</Table.Th>
                  <Table.Th>对象</Table.Th>
                  <Table.Th>IP</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {(audit.data?.entries ?? []).map((a) => (
                  <Table.Tr key={a.id}>
                    <Table.Td>
                      <Text size="xs">
                        {new Date(a.createdAt * 1000).toLocaleString()}
                      </Text>
                    </Table.Td>
                    <Table.Td>{a.username || '-'}</Table.Td>
                    <Table.Td>{a.action}</Table.Td>
                    <Table.Td>{a.target || '-'}</Table.Td>
                    <Table.Td>{a.ip || '-'}</Table.Td>
                  </Table.Tr>
                ))}
                {(audit.data?.entries ?? []).length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={5}>
                      <ErrorText>暂无记录</ErrorText>
                    </Table.Td>
                  </Table.Tr>
                )}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>

      <Modal
        opened={importOpen}
        onClose={() => setImportOpen(false)}
        title="导入配置"
        size="lg"
      >
        <Stack gap="sm">
          <Alert color="yellow" icon={<IconAlertCircle size={16} />}>
            导入会覆盖现有的监控项、事件和维护计划。账号与安全设置不会被修改。
          </Alert>
          <TextInput
            type="file"
            label="选择备份文件"
            accept="application/json"
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0]
              if (file) setImportText(await file.text())
            }}
          />
          <Text size="xs" c="dimmed">
            或者直接把备份 JSON 粘贴到下面：
          </Text>
          <textarea
            style={{
              width: '100%',
              minHeight: 160,
              fontFamily: 'monospace',
              fontSize: 12,
            }}
            value={importText}
            onChange={(e) => setImportText(e.currentTarget.value)}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setImportOpen(false)}>
              取消
            </Button>
            <Button onClick={doImport} disabled={readOnly || !importText.trim()}>
              确认导入
            </Button>
          </Group>
        </Stack>
      </Modal>
    </AdminLayout>
  )
}
