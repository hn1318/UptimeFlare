import Head from 'next/head'
import { Inter } from 'next/font/google'
import Header from '@/components/Header'
import { Box, Button, Center, Container, Group, Select, Text } from '@mantine/core'
import Footer from '@/components/Footer'
import { useEffect, useState } from 'react'
import MaintenanceAlert from '@/components/MaintenanceAlert'
import NoIncidentsAlert from '@/components/NoIncidents'
import { useTranslation } from 'react-i18next'
import { ensureSeeded } from '@/lib/seed'
import {
  getPageSettings,
  getSecuritySettings,
  listMaintenances,
  listMonitors,
} from '@/lib/models'
import { checkBasicAuth } from '@/lib/auth'
import type { MaintenanceRow, PageSettings } from '@/types/db'

export const runtime = 'experimental-edge'
const inter = Inter({ subsets: ['latin'] })

type Props = {
  unauthorized?: boolean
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
  await ensureSeeded(env)

  const security = await getSecuritySettings(env)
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
        page: { title: 'Unauthorized', links: [] },
        maintenances: [],
        monitors: [],
        monitorNames: {},
      },
    }
  }

  const [page, maintenances, monitorRows] = await Promise.all([
    getPageSettings(env),
    listMaintenances(env),
    listMonitors(env, { onlyEnabled: true }),
  ])

  const monitorNames: Record<string, string> = {}
  for (const m of monitorRows) monitorNames[m.id] = m.name

  return {
    props: {
      page,
      maintenances,
      monitors: monitorRows.map((m) => ({ id: m.id, name: m.name })),
      monitorNames,
    },
  }
}
