import Head from 'next/head'
import { Inter } from 'next/font/google'
import { MonitorTarget } from '@/types/config'
import OverallStatus from '@/components/OverallStatus'
import Header from '@/components/Header'
import MonitorList from '@/components/MonitorList'
import { Center, Text } from '@mantine/core'
import MonitorDetail from '@/components/MonitorDetail'
import Footer from '@/components/Footer'
import { useTranslation } from 'react-i18next'
import { useEffect } from 'react'
import { CompactedMonitorStateWrapper } from '@/worker/src/store'
import { ensureSeeded } from '@/lib/seed'
import {
  getGroups,
  getPageSettings,
  getSecuritySettings,
  listMaintenances,
  listMonitors,
  monitorRowToTarget,
} from '@/lib/models'
import { getFromStore } from '@/worker/src/store'
import { checkBasicAuth } from '@/lib/auth'
import { deriveMaintenanceStatus } from '@/util/maintenance'
import type { GroupDef, MaintenanceRow, PageSettings } from '@/types/db'

export const runtime = 'experimental-edge'
const inter = Inter({ subsets: ['latin'] })

type Props = {
  unauthorized?: boolean
  compactedStateStr: string
  monitors: MonitorTarget[]
  groups: GroupDef[]
  page: PageSettings
  maintenances: MaintenanceRow[]
  maintenanceMonitorIds: string[]
  monitorNames: Record<string, string>
}

function applyTheme(theme?: string) {
  if (!theme || theme === 'auto') return
  document.documentElement.setAttribute('data-mantine-color-scheme', theme)
}

export default function Home(props: Props) {
  const { t } = useTranslation('common')
  const { page, monitors, groups, maintenances, maintenanceMonitorIds, monitorNames } = props

  useEffect(() => {
    applyTheme(page.theme)
  }, [page.theme])

  if (props.unauthorized) {
    return (
      <Center style={{ minHeight: '60vh' }}>
        <Text fw={700}>401 · 该状态页需要访问密码</Text>
      </Center>
    )
  }

  let state = new CompactedMonitorStateWrapper(props.compactedStateStr).uncompact()

  // Specify monitorId in URL hash to view a specific monitor (can be used in iframe)
  const monitorId = window.location.hash.substring(1)
  if (monitorId) {
    const monitor = monitors.find((monitor) => monitor.id === monitorId)
    if (!monitor || !state) {
      return <Text fw={700}>{t('Monitor not found', { id: monitorId })}</Text>
    }
    return (
      <div style={{ maxWidth: '810px' }}>
        <MonitorDetail
          monitor={monitor}
          state={state}
          page={page}
          maintenanceMonitorIds={maintenanceMonitorIds}
          maintenances={maintenances}
        />
      </div>
    )
  }

  return (
    <>
      <Head>
        <title>{page.title}</title>
        <link rel="icon" href={page.favicon || '/favicon.png'} />
        {page.description && <meta name="description" content={page.description} />}
        {page.customCss && <style dangerouslySetInnerHTML={{ __html: page.customCss }} />}
      </Head>

      <main className={inter.className}>
        <Header page={page} />

        {state.lastUpdate === 0 ? (
          <Center>
            <Text fw={700}>{t('Monitor State not defined')}</Text>
          </Center>
        ) : (
          <div>
            <OverallStatus
              state={state}
              maintenances={maintenances}
              monitorNames={monitorNames}
              page={page}
              grouped={groups.length > 0}
              description={page.description}
            />
            <MonitorList
              monitors={monitors}
              state={state}
              groups={groups}
              page={page}
              maintenanceMonitorIds={maintenanceMonitorIds}
              maintenances={maintenances}
            />
          </div>
        )}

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
  if (security.statusPagePassword) {
    const provided = readAuthHeader(context?.req)
    if (!checkBasicAuth(provided, security.statusPagePassword)) {
      // Best effort: trigger the browser's Basic auth prompt when the runtime
      // exposes a response object (Node runtime). Edge runtime simply renders 401.
      try {
        context?.res?.setHeader?.('WWW-Authenticate', 'Basic realm="UptimeFlare"')
        if (context?.res) context.res.statusCode = 401
      } catch {
        // ignore
      }
      return {
        props: {
          unauthorized: true,
          compactedStateStr: '',
          monitors: [],
          groups: [],
          page: { title: 'Unauthorized', links: [] },
          maintenances: [],
          maintenanceMonitorIds: [],
          monitorNames: {},
        },
      }
    }
  }

  // Read state as string from storage, to avoid hitting server-side cpu time limit
  const compactedStateStr = await getFromStore(env, 'state')

  const [monitorRows, groups, page, maintenances] = await Promise.all([
    listMonitors(env, { onlyEnabled: true }),
    getGroups(env),
    getPageSettings(env),
    listMaintenances(env),
  ])

  const now = Math.round(Date.now() / 1000)
  const maintenanceMonitorIds = maintenances
    .filter((m) => deriveMaintenanceStatus(m, now) === 'INPROGRESS')
    .flatMap((m) => m.monitorIds || [])

  const monitorNames: Record<string, string> = {}
  for (const m of monitorRows) monitorNames[m.id] = m.name

  // Only present the public-safe fields to the client
  const monitors = monitorRows.map((row) => {
    const target = monitorRowToTarget(row)
    return {
      id: target.id,
      name: target.name,
      tooltip: target.tooltip,
      statusPageLink: target.statusPageLink,
      hideLatencyChart: target.hideLatencyChart,
      groupKey: row.groupKey,
    }
  })

  return {
    props: {
      compactedStateStr,
      monitors,
      groups,
      page,
      maintenances,
      maintenanceMonitorIds,
      monitorNames,
    },
  }
}
