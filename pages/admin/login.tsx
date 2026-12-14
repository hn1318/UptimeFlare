import { useState } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import {
  Alert,
  Button,
  Card,
  Container,
  Group,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import { IconAlertCircle, IconLock } from '@tabler/icons-react'
import { api, useAuthState } from '@/components/admin/api'

export const runtime = 'experimental-edge'

export default function AdminLogin() {
  const router = useRouter()
  const auth = useAuthState()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const bootstrap = auth.needsBootstrap

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await api.post('/api/admin/auth', {
        action: bootstrap ? 'bootstrap' : 'login',
        username,
        password,
      })
      await auth.reload()
      router.replace('/admin')
    } catch (err: any) {
      setError(err?.message || '登录失败')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Head>
        <title>登录 · UptimeFlare 后台</title>
      </Head>
      <Container size={420} py={80}>
        <Card shadow="sm" padding="lg" radius="md" withBorder>
          <Stack gap="md">
            <Group gap="xs">
              <IconLock size={22} />
              <Title order={4}>{bootstrap ? '创建第一个管理员' : '登录后台'}</Title>
            </Group>

            {bootstrap && (
              <Alert color="blue" variant="light">
                当前还没有任何管理员账号。填写用户名和密码即可创建第一个管理员（密码至少 8 位）。
              </Alert>
            )}

            {error && (
              <Alert color="red" variant="light" icon={<IconAlertCircle size={16} />}>
                {error}
              </Alert>
            )}

            <form onSubmit={submit}>
              <Stack gap="sm">
                <TextInput
                  label="用户名"
                  value={username}
                  onChange={(e) => setUsername(e.currentTarget.value)}
                  required
                  autoComplete="username"
                />
                <PasswordInput
                  label="密码"
                  value={password}
                  onChange={(e) => setPassword(e.currentTarget.value)}
                  required
                  autoComplete={bootstrap ? 'new-password' : 'current-password'}
                  description={bootstrap ? '至少 8 位' : undefined}
                />
                <Button type="submit" loading={submitting} fullWidth>
                  {bootstrap ? '创建并登录' : '登录'}
                </Button>
              </Stack>
            </form>

            <Text size="xs" c="dimmed">
              登录状态通过 HttpOnly Cookie 保持，会话时长可在「账号与系统」中调整。
            </Text>
          </Stack>
        </Card>
      </Container>
    </>
  )
}
