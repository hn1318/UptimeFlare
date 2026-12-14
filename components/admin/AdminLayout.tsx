import { useEffect } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import {
  Anchor,
  Badge,
  Box,
  Button,
  Container,
  Group,
  Loader,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import {
  IconActivityHeartbeat,
  IconAlertTriangle,
  IconBell,
  IconDashboard,
  IconLayout,
  IconLogout,
  IconSettings,
  IconTool,
} from '@tabler/icons-react'
import { AuthProvider, useAdminAuth, useAuthState } from './api'

const NAV = [
  { href: '/admin', label: '仪表盘', icon: IconDashboard },
  { href: '/admin/monitors', label: '监控项', icon: IconActivityHeartbeat },
  { href: '/admin/incidents', label: '事件', icon: IconAlertTriangle },
  { href: '/admin/maintenances', label: '维护计划', icon: IconTool },
  { href: '/admin/notifications', label: '通知渠道', icon: IconBell },
  { href: '/admin/page', label: '页面与分组', icon: IconLayout },
  { href: '/admin/system', label: '账号与系统', icon: IconSettings },
]

export default function AdminLayout({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  const auth = useAuthState()
  const router = useRouter()

  useEffect(() => {
    if (!auth.loading && !auth.user) {
      router.replace('/admin/login')
    }
  }, [auth.loading, auth.user, router])

  if (auth.loading || !auth.user) {
    return (
      <Group justify="center" align="center" style={{ minHeight: '60vh' }}>
        <Loader />
      </Group>
    )
  }

  return (
    <AuthProvider value={auth}>
      <Head>
        <title>{`${title} · UptimeFlare 后台`}</title>
      </Head>

      <Box
        component="header"
        style={{
          borderBottom: '1px solid var(--mantine-color-default-border)',
          padding: '12px 0',
          marginBottom: 24,
        }}
      >
        <Container size="lg">
          <Group justify="space-between" wrap="wrap">
            <Group gap="xs">
              <Title order={4}>UptimeFlare 后台</Title>
              <Badge variant="light" color={auth.user.role === 'admin' ? 'blue' : 'gray'}>
                {auth.user.username}（{auth.user.role === 'admin' ? '管理员' : '只读'}）
              </Badge>
            </Group>
            <Group gap="xs">
              <Anchor component={Link} href="/" size="sm">
                查看状态页
              </Anchor>
              <Button
                variant="subtle"
                color="red"
                size="xs"
                leftSection={<IconLogout size={16} />}
                onClick={async () => {
                  await auth.logout()
                  router.replace('/admin/login')
                }}
              >
                退出
              </Button>
            </Group>
          </Group>

          <Group gap={4} mt="sm" wrap="wrap">
            {NAV.map((item) => {
              const Icon = item.icon
              const active =
                item.href === '/admin'
                  ? router.pathname === '/admin'
                  : router.pathname.startsWith(item.href)
              return (
                <Button
                  key={item.href}
                  component={Link}
                  href={item.href}
                  variant={active ? 'light' : 'subtle'}
                  size="xs"
                  leftSection={<Icon size={16} />}
                >
                  {item.label}
                </Button>
              )
            })}
          </Group>
        </Container>
      </Box>

      <Container size="lg" pb="xl">
        <Stack gap="lg">
          <Title order={3}>{title}</Title>
          {children}
        </Stack>
      </Container>
    </AuthProvider>
  )
}

/** Small helper used by the admin pages for consistent error display. */
export function ErrorText({ children }: { children: React.ReactNode }) {
  return (
    <Text c="red" size="sm">
      {children}
    </Text>
  )
}

export function useIsViewer(): boolean {
  const { user } = useAdminAuth()
  return user?.role === 'viewer'
}
