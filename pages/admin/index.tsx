import { useEffect } from 'react'
import { useRouter } from 'next/router'
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  SimpleGrid,
  Stack,
  Table,
  Text,
} from '@mantine/core'
import { IconAlertCircle, IconRefresh } from '@tabler/icons-react'
import AdminLayout, { ErrorText } from '@/components/admin/AdminLayout'
import { useLoader } from '@/components/admin/api'

export const runtime = 'experimental-edge'

function StatCard({
  label,
  value,
  color,
  hint,
}: {
  label: string
  value: React.ReactNode
  color?: string
  hint?: string
}) {
  return (
    <Card shadow="xs" padding="md" radius="md" withBorder>
      <Stack gap={4}>
        <Text size="xs" c="dimmed">
          {label}
        </Text>
        <Text fw={700} size="xl" c={color}>
          {value}
        </Text>
        {hint && (
          <Text size="xs" c="dimmed">
            {hint}
          </Text>
        )}
      </Stack>
    </Card>
  )
}

const PAGE_STATUS_LABEL: Record<string, { text: string; color: string }> = {
  UP: { text: 'UP（全部正常）', color: 'green' },
  HASISSUES: { text: 'HASISSUES（存在故障）', color: 'red' },
  UNDERMAINTENANCE: { text: 'UNDERMAINTENANCE（维护中）', color: 'yellow' },
}

export default function AdminDashboard() {
  const router = useRouter()
  const { data, loading, error, reload } = useLoader<any>('/api/admin/overview')

  useEffect(() => {
    // no-op: keeps the hook order stable if we add polling later
  }, [])

  return (
    <AdminLayout title="仪表盘">
      <Group justify="space-between">
        <Text c="dimmed" size="sm">
          最近一次检测：
          {data?.lastUpdate
            ? new Date(data.lastUpdate * 1000).toLocaleString()
            : '暂无数据（等待 Worker 首次运行）'}
        </Text>
        <Button
          variant="default"
          size="xs"
          leftSection={<IconRefresh size={16} />}
          onClick={reload}
          loading={loading}
        >
          刷新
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
        data && (
          <>
            <Card shadow="xs" padding="md" radius="md" withBorder>
              <Group justify="space-between">
                <Text fw={600}>当前页面状态</Text>
                <Badge
                  size="lg"
                  color={PAGE_STATUS_LABEL[data.pageStatus]?.color ?? 'gray'}
                  variant="light"
                >
                  {PAGE_STATUS_LABEL[data.pageStatus]?.text ?? data.pageStatus}
                </Badge>
              </Group>
              <Text size="xs" c="dimmed" mt="xs">
                该值与 <code>/summary.json</code> 的 <code>page.status</code> 一致。
              </Text>
            </Card>

            <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }}>
              <StatCard
                label="监控项"
                value={`${data.monitors.enabled}/${data.monitors.total}`}
                hint="启用 / 总数"
              />
              <StatCard
                label="当前离线"
                value={data.monitors.down}
                color={data.monitors.down > 0 ? 'red' : undefined}
              />
              <StatCard
                label="未解决事件"
                value={data.incidents.open}
                color={data.incidents.open > 0 ? 'red' : undefined}
                hint={`自动 ${data.incidents.auto} · 手动 ${data.incidents.manual}`}
              />
              <StatCard
                label="维护计划"
                value={data.maintenances.total}
                hint={`进行中 ${data.maintenances.inProgress} · 未开始 ${data.maintenances.upcoming}`}
              />
              <StatCard
                label="通知渠道"
                value={`${data.notifications.enabled}/${data.notifications.total}`}
                hint="启用 / 总数"
              />
              <StatCard label="管理员账号" value={data.users} />
            </SimpleGrid>

            <Card shadow="xs" padding="md" radius="md" withBorder>
              <Text fw={600} mb="xs">
                监控项实时状态
              </Text>
              <Table.ScrollContainer minWidth={520}>
                <Table striped highlightOnHover>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>名称</Table.Th>
                      <Table.Th>状态</Table.Th>
                      <Table.Th>延迟</Table.Th>
                      <Table.Th>可用率</Table.Th>
                      <Table.Th>位置</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {(data.statuses || []).map((s: any) => (
                      <Table.Tr key={s.id}>
                        <Table.Td>{s.name}</Table.Td>
                        <Table.Td>
                          <Badge color={s.up ? 'green' : 'red'} variant="light">
                            {s.up ? '在线' : '离线'}
                          </Badge>
                        </Table.Td>
                        <Table.Td>{s.latency === null ? '-' : `${s.latency} ms`}</Table.Td>
                        <Table.Td>
                          {s.uptime === null ? '-' : `${s.uptime.toFixed(2)}%`}
                        </Table.Td>
                        <Table.Td>{s.location || '-'}</Table.Td>
                      </Table.Tr>
                    ))}
                    {(data.statuses || []).length === 0 && (
                      <Table.Tr>
                        <Table.Td colSpan={5}>
                          <Text c="dimmed" size="sm">
                            还没有监控项，
                            <Button
                              variant="subtle"
                              size="compact-xs"
                              onClick={() => router.push('/admin/monitors')}
                            >
                              去添加
                            </Button>
                          </Text>
                        </Table.Td>
                      </Table.Tr>
                    )}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            </Card>

            <Card shadow="xs" padding="md" radius="md" withBorder>
              <Text fw={600} mb="xs">
                最近操作
              </Text>
              <Stack gap={4}>
                {(data.recentAudit || []).map((a: any) => (
                  <Group key={a.id} justify="space-between" wrap="nowrap">
                    <Text size="sm">
                      <b>{a.username || '系统'}</b> · {a.action}
                      {a.target ? ` · ${a.target}` : ''}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {new Date(a.createdAt * 1000).toLocaleString()}
                    </Text>
                  </Group>
                ))}
                {(data.recentAudit || []).length === 0 && (
                  <ErrorText>暂无记录</ErrorText>
                )}
              </Stack>
            </Card>
          </>
        )
      )}
    </AdminLayout>
  )
}
