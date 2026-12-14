import { useEffect, useState } from 'react'
import {
  ActionIcon,
  Alert,
  Button,
  Card,
  Checkbox,
  Group,
  Loader,
  NumberInput,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import { IconAlertCircle, IconPlus, IconTrash } from '@tabler/icons-react'
import AdminLayout from '@/components/admin/AdminLayout'
import { api, useAdminAuth, useLoader } from '@/components/admin/api'
import type { GroupDef, PageLink, PageSettings } from '@/types/db'

export const runtime = 'experimental-edge'

const ICON_OPTIONS = [
  { value: 'globe', label: '地球（公开）' },
  { value: 'lock', label: '锁（内部）' },
  { value: 'folder', label: '文件夹' },
  { value: 'server', label: '服务器' },
  { value: 'database', label: '数据库' },
  { value: 'cloud', label: '云' },
  { value: 'code', label: '代码' },
  { value: 'star', label: '星标' },
]

export default function AdminPageSettings() {
  const { user } = useAdminAuth()
  const readOnly = user?.role === 'viewer'
  const loaded = useLoader<{ page: PageSettings; groups: GroupDef[] }>('/api/admin/settings')

  const [page, setPage] = useState<PageSettings | null>(null)
  const [groups, setGroups] = useState<GroupDef[]>([])
  const [savingPage, setSavingPage] = useState(false)
  const [savingGroups, setSavingGroups] = useState(false)
  const [message, setMessage] = useState<{ color: string; text: string } | null>(null)

  useEffect(() => {
    if (loaded.data) {
      setPage(loaded.data.page)
      setGroups(loaded.data.groups)
    }
  }, [loaded.data])

  const savePage = async () => {
    if (!page) return
    setSavingPage(true)
    setMessage(null)
    try {
      await api.put('/api/admin/settings?key=page', page)
      setMessage({ color: 'green', text: '页面设置已保存，刷新状态页即可生效。' })
    } catch (e: any) {
      setMessage({ color: 'red', text: e?.message || '保存失败' })
    } finally {
      setSavingPage(false)
    }
  }

  const saveGroups = async () => {
    setSavingGroups(true)
    setMessage(null)
    try {
      await api.put('/api/admin/settings?key=groups', groups)
      setMessage({ color: 'green', text: '分组已保存。' })
    } catch (e: any) {
      setMessage({ color: 'red', text: e?.message || '保存失败' })
    } finally {
      setSavingGroups(false)
    }
  }

  const setLink = (index: number, patch: Partial<PageLink>) => {
    if (!page) return
    const links = [...page.links]
    links[index] = { ...links[index], ...patch }
    setPage({ ...page, links })
  }

  return (
    <AdminLayout title="页面与分组">
      {loaded.error && (
        <Alert color="red" icon={<IconAlertCircle size={16} />}>
          {loaded.error}
        </Alert>
      )}
      {message && <Alert color={message.color}>{message.text}</Alert>}

      {loaded.loading && !page ? (
        <Group justify="center" py="xl">
          <Loader />
        </Group>
      ) : (
        page && (
          <>
            <Card shadow="xs" padding="md" radius="md" withBorder>
              <Title order={5} mb="sm">
                页面信息
              </Title>
              <Stack gap="sm">
                <Group grow>
                  <TextInput
                    label="标题"
                    required
                    value={page.title}
                    onChange={(e) => setPage({ ...page, title: e.currentTarget.value })}
                  />
                  <Select
                    label="主题"
                    data={[
                      { value: 'auto', label: '跟随系统' },
                      { value: 'light', label: '浅色' },
                      { value: 'dark', label: '深色' },
                    ]}
                    value={page.theme ?? 'auto'}
                    onChange={(v) => setPage({ ...page, theme: (v as any) || 'auto' })}
                  />
                </Group>
                <TextInput
                  label="副标题 / 描述"
                  value={page.description ?? ''}
                  onChange={(e) => setPage({ ...page, description: e.currentTarget.value })}
                />
                <Group grow>
                  <TextInput
                    label="Logo 地址"
                    placeholder="/logo.svg"
                    value={page.logo ?? ''}
                    onChange={(e) => setPage({ ...page, logo: e.currentTarget.value })}
                  />
                  <TextInput
                    label="Favicon 地址"
                    placeholder="/favicon.png"
                    value={page.favicon ?? ''}
                    onChange={(e) => setPage({ ...page, favicon: e.currentTarget.value })}
                  />
                </Group>
              </Stack>
            </Card>

            <Card shadow="xs" padding="md" radius="md" withBorder>
              <Group justify="space-between" mb="sm">
                <Title order={5}>顶部导航链接</Title>
                <Button
                  size="xs"
                  leftSection={<IconPlus size={14} />}
                  onClick={() => setPage({ ...page, links: [...page.links, { link: '', label: '' }] })}
                  disabled={readOnly}
                >
                  添加链接
                </Button>
              </Group>
              <Stack gap="xs">
                {page.links.map((link, index) => (
                  <Group key={index} align="flex-end" wrap="nowrap">
                    <TextInput
                      label="名称"
                      style={{ flex: 1 }}
                      value={link.label}
                      onChange={(e) => setLink(index, { label: e.currentTarget.value })}
                    />
                    <TextInput
                      label="地址"
                      style={{ flex: 2 }}
                      value={link.link}
                      onChange={(e) => setLink(index, { link: e.currentTarget.value })}
                    />
                    <Checkbox
                      label="高亮"
                      checked={!!link.highlight}
                      onChange={(e) => setLink(index, { highlight: e.currentTarget.checked })}
                    />
                    <ActionIcon
                      color="red"
                      variant="subtle"
                      onClick={() =>
                        setPage({ ...page, links: page.links.filter((_, i) => i !== index) })
                      }
                      disabled={readOnly}
                    >
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Group>
                ))}
                {page.links.length === 0 && (
                  <Text c="dimmed" size="sm">
                    暂无导航链接。
                  </Text>
                )}
              </Stack>
            </Card>

            <Card shadow="xs" padding="md" radius="md" withBorder>
              <Title order={5} mb="sm">
                显示项
              </Title>
              <Stack gap="xs">
                <Switch
                  label="显示延迟图表"
                  checked={page.showLatencyChart !== false}
                  onChange={(e) =>
                    setPage({ ...page, showLatencyChart: e.currentTarget.checked })
                  }
                />
                <Switch
                  label="显示 90 天可用率条"
                  checked={page.showUptimeBars !== false}
                  onChange={(e) => setPage({ ...page, showUptimeBars: e.currentTarget.checked })}
                />
                <Switch
                  label="显示总可用率百分比"
                  checked={page.showOverallUptime !== false}
                  onChange={(e) =>
                    setPage({ ...page, showOverallUptime: e.currentTarget.checked })
                  }
                />
                <Switch
                  label="隐藏「历史故障」入口"
                  checked={!!page.hideIncidentHistory}
                  onChange={(e) =>
                    setPage({ ...page, hideIncidentHistory: e.currentTarget.checked })
                  }
                />
                <TextInput
                  label="即将进行的维护提示颜色"
                  value={page.maintenances?.upcomingColor ?? 'gray'}
                  onChange={(e) =>
                    setPage({
                      ...page,
                      maintenances: { ...page.maintenances, upcomingColor: e.currentTarget.value },
                    })
                  }
                />
              </Stack>
            </Card>

            <Card shadow="xs" padding="md" radius="md" withBorder>
              <Title order={5} mb="sm">
                自定义样式与页脚
              </Title>
              <Stack gap="sm">
                <Textarea
                  label="自定义 CSS"
                  description="会注入到状态页 <style> 中，可用于微调外观"
                  autosize
                  minRows={3}
                  value={page.customCss ?? ''}
                  onChange={(e) => setPage({ ...page, customCss: e.currentTarget.value })}
                />
                <Textarea
                  label="自定义页脚 HTML"
                  description="留空则使用默认页脚"
                  autosize
                  minRows={2}
                  value={page.customFooter ?? ''}
                  onChange={(e) => setPage({ ...page, customFooter: e.currentTarget.value })}
                />
              </Stack>
              <Group justify="flex-end" mt="md">
                <Button onClick={savePage} loading={savingPage} disabled={readOnly}>
                  保存页面设置
                </Button>
              </Group>
            </Card>

            <Card shadow="xs" padding="md" radius="md" withBorder>
              <Group justify="space-between" mb="sm">
                <Title order={5}>监控项分组</Title>
                <Button
                  size="xs"
                  leftSection={<IconPlus size={14} />}
                  onClick={() =>
                    setGroups([
                      ...groups,
                      {
                        key: `group_${Date.now().toString(36)}`,
                        name: '新分组',
                        icon: 'folder',
                        order: groups.length,
                      },
                    ])
                  }
                  disabled={readOnly}
                >
                  添加分组
                </Button>
              </Group>
              <Text size="xs" c="dimmed" mb="xs">
                分组的 key 会与监控项的「分组」字段对应。修改 key 后记得同步修改相关监控项。
              </Text>
              <Stack gap="xs">
                {groups.map((g, index) => (
                  <Group key={index} align="flex-end" wrap="nowrap">
                    <TextInput
                      label="key"
                      style={{ flex: 1 }}
                      value={g.key}
                      onChange={(e) => {
                        const next = [...groups]
                        next[index] = { ...g, key: e.currentTarget.value }
                        setGroups(next)
                      }}
                    />
                    <TextInput
                      label="显示名称"
                      style={{ flex: 1 }}
                      value={g.name}
                      onChange={(e) => {
                        const next = [...groups]
                        next[index] = { ...g, name: e.currentTarget.value }
                        setGroups(next)
                      }}
                    />
                    <Select
                      label="图标"
                      style={{ flex: 1 }}
                      data={ICON_OPTIONS}
                      value={g.icon}
                      onChange={(v) => {
                        const next = [...groups]
                        next[index] = { ...g, icon: v || 'folder' }
                        setGroups(next)
                      }}
                    />
                    <NumberInput
                      label="排序"
                      style={{ width: 90 }}
                      value={g.order}
                      onChange={(v) => {
                        const next = [...groups]
                        next[index] = { ...g, order: Number(v) || 0 }
                        setGroups(next)
                      }}
                    />
                    <ActionIcon
                      color="red"
                      variant="subtle"
                      onClick={() => setGroups(groups.filter((_, i) => i !== index))}
                      disabled={readOnly}
                    >
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Group>
                ))}
                {groups.length === 0 && (
                  <Text c="dimmed" size="sm">
                    暂无分组，监控项会显示在「未分组」中。
                  </Text>
                )}
              </Stack>
              <Group justify="flex-end" mt="md">
                <Button onClick={saveGroups} loading={savingGroups} disabled={readOnly}>
                  保存分组
                </Button>
              </Group>
            </Card>
          </>
        )
      )}
    </AdminLayout>
  )
}
