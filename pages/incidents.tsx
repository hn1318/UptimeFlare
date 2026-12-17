import Head from 'next/head'
import { Inter } from 'next/font/google'
import Header from '@/components/Header'
import { Box, Button, Center, Container, Group, Select, Stack, Text, Title } from '@mantine/core'
import { IconAlertTriangle } from '@tabler/icons-react'
import Footer from '@/components/Footer'
import { useEffect, useState } from 'react'
import MaintenanceAlert from '@/components/MaintenanceAlert'
import NoIncidentsAlert from '@/components/NoIncidents'
import { useTranslation } from 'react-i18next'
import { checkBasicAuth } from '@/lib/auth'
import { buildMonitorNames, loadIncidentsPageData } from '@/lib/page-data'
import { DEFAULT_PAGE_SETTINGS, type MaintenanceRow, type PageSettings } from '@/types/db'

export const runtime = 'experimental-edge'
const inter = Inter({ subsets: ['latin'] })

type Props = {
  unauthorized?: boolean
  loadError?: boolean
  page: PageSettings
  maintenances: MaintenanceRow[]
  monitors: { id: string; name: string }[]
  monitorNames: Record<string, string>
}

function getSelectedMonth() {
  const hash = window.location.hash.replace('#', '')
  if (!hash) {
    const now = new Date()
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0')
  }
  return hash.split('-').splice(0, 2).join('-')
}

function monthOf(sec: number) {
  const d = new Date(sec * 1000)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
}

function getPrevNextMonth(monthStr: string) {
  const [year, month] = monthStr.split('-').map(Number)
  const date = new Date(year, month - 1)
  const prev = new Date(date)
  prev.setMonth(prev.getMonth() - 1)
  const next = new Date(date)
  next.setMonth(next.getMonth() + 1)
  return {
    prev: prev.getFullYear() + '-' + String(prev.getMonth() + 1).padStart(2, '0'),
    next: next.getFullYear() + '-' + String(next.getMonth() + 1).padStart(2, '0'),
  }
}

export default function IncidentsPage(props: Props) {
  const { t } = useTranslation('common')
  const { page, maintenances, monitors, monitorNames } = props
  const [selectedMonitor, setSelectedMonitor] = useState<string | null>('')
  const [selectedMonth, setSelectedMonth] = useState(getSelectedMonth())

  useEffect(() => {
    const onHashChange = () => setSelectedMonth(getSelectedMonth())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  if (props.unauthorized) {
    return (
      <Center style={{ minHeight: '60vh' }}>
        <Text fw={700}>401 · 该页面需要访问密码</Text>
      </Center>
    )
  }

  if (props.loadError) {
    return (
      <>
        <Head>
          <title>{page.title}</title>
        </Head>
        <main className={inter.className}>
          <Header page={page} />
          <Center style={{ minHeight: '50vh', padding: '0 16px' }}>
            <Stack align="center" gap="xs" style={{ maxWidth: 420, textAlign: 'center' }}>
              <IconAlertTriangle style={{ width: 56, height: 56, color: '#d97706' }} />
              <Title order={3}>{t('Unable to load status data')}</Title>
              <Text c="dimmed">{t('The status page is temporarily unavailable. It will retry automatically.')}</Text>
              <Button variant="light" mt="sm" onClick={() => window.location.reload()}>
                {t('Try again')}
              </Button>
            </Stack>
          </Center>
          <Footer page={page} />
        </main>
      </>
    )
  }

  const filtered = maintenances
    .filter((m) => monthOf(m.start) === selectedMonth)
    .filter((m) => !selectedMonitor || (m.monitorIds || []).includes(selectedMonitor))
    .sort((a, b) => (a.start > b.start ? -1 : 1))

  const { prev, next } = getPrevNextMonth(selectedMonth)

  const monitorOptions = [
    { value: '', label: t('All') },
    ...monitors.map((monitor) => ({ value: monitor.id, label: monitor.name })),
  ]

  return (
    <>
      <Head>
        <title>{page.title}</title>
        <link rel="icon" href={page.favicon || '/favicon.png'} />
        {page.customCss && <style dangerouslySetInnerHTML={{ __html: page.customCss }} />}
      </Head>

      <main className={inter.className}>
        <Header page={page} style={{ marginBottom: '40px' }} />
        <Center>
          <Container size="md" style={{ width: '100%' }}>
            <Group justify="end" mb="md">
              <Select
                placeholder={t('Select monitor')}
                data={monitorOptions}
                value={selectedMonitor}
                onChange={setSelectedMonitor}
                clearable
                style={{ maxWidth: 300, float: 'right' }}
              />
            </Group>
            <Box>
              {filtered.length === 0 ? (
                <NoIncidentsAlert />
              ) : (
                filtered.map((m) => (
                  <MaintenanceAlert
                    key={m.id}
                    maintenance={m}
                    monitorNames={(m.monitorIds || []).map((id) => monitorNames[id] ?? id)}
                  />
                ))
              )}
            </Box>
            <Group justify="space-between" mt="md">
              <Button variant="default" onClick={() => (window.location.hash = prev)}>
                {t('Backwards')}
              </Button>
              <Box style={{ alignSelf: 'center', fontWeight: 500, fontSize: 18 }}>
                {selectedMonth}
              </Box>
              <Button variant="default" onClick={() => (window.location.hash = next)}>
                {t('Forward')}
              </Button>
            </Group>
          </Container>
        </Center>
        <Footer page={page} />
      </main>
    </>
  )
}

function readAuthHeader(req: any): string | null {
  const headers = req?.headers
  if (!headers) return null
  if (typeof headers.get === 'function') return headers.get('authorization')
  return headers.authorization ?? headers.Authorization ?? null
}

export async function getServerSideProps(context: any) {
  const env = process.env as any

  let data: Awaited<ReturnType<typeof loadIncidentsPageData>>
  try {
    data = await loadIncidentsPageData(env)
  } catch (err) {
    console.error('[incidents] failed to load page data:', err)
    try {
      if (context?.res) context.res.statusCode = 503
    } catch {
      // ignore
    }
    return {
      props: {
        loadError: true,
        page: DEFAULT_PAGE_SETTINGS,
        maintenances: [],
        monitors: [],
        monitorNames: {},
      },
    }
  }

  const { page, maintenances, monitors: monitorRows, security } = data

  if (security.statusPagePassword && !checkBasicAuth(readAuthHeader(context?.req), security.statusPagePassword)) {
    try {
      context?.res?.setHeader?.('WWW-Authenticate', 'Basic realm="UptimeFlare"')
      if (context?.res) context.res.statusCode = 401
    } catch {
      // ignore
    }
    return {
      props: {
        unauthorized: true,
        page: DEFAULT_PAGE_SETTINGS,
        maintenances: [],
        monitors: [],
        monitorNames: {},
      },
    }
  }

  const monitors = monitorRows.map((m) => ({ id: m.id, name: m.name }))

  return {
    props: {
      page,
      maintenances,
      monitors,
      monitorNames: buildMonitorNames(monitors),
    },
  }
}
