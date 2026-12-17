import Head from 'next/head'
import { Inter } from 'next/font/google'
import { PublicMonitorTarget } from '@/types/config'
import OverallStatus from '@/components/OverallStatus'
import Header from '@/components/Header'
import MonitorList from '@/components/MonitorList'
import { Button, Center, Stack, Text, Title } from '@mantine/core'
import { IconAlertTriangle } from '@tabler/icons-react'
import MonitorDetail from '@/components/MonitorDetail'
import Footer from '@/components/Footer'
import { useTranslation } from 'react-i18next'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CompactedMonitorStateWrapper } from '@/worker/src/store'
import { checkBasicAuth } from '@/lib/auth'
import {
  buildMonitorNames,
  computeDataFingerprint,
  computeMaintenanceMonitorIds,
  loadStatusPageData,
  toPublicMonitor,
} from '@/lib/page-data'
import { useStatusRefresh } from '@/util/useStatusRefresh'
import { DEFAULT_PAGE_SETTINGS, type GroupDef, type MaintenanceRow, type PageSettings } from '@/types/db'
import type { StatusSnapshot } from '@/types/api'

export const runtime = 'experimental-edge'
const inter = Inter({ subsets: ['latin'] })

type Props = {
  unauthorized?: boolean
  loadError?: boolean
  compactedStateStr: string
  monitors: PublicMonitorTarget[]
  groups: GroupDef[]
  page: PageSettings
  maintenances: MaintenanceRow[]
  maintenanceMonitorIds: string[]
  monitorNames: Record<string, string>
  /** Fingerprint of the initial SSR payload, lets the first poll return `changed: false`. */
  fingerprint?: string
}

type LiveStatus = {
  compactedStateStr: string
  monitors: PublicMonitorTarget[]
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
  const [ready, setReady] = useState(!props.loadError)
  const [live, setLive] = useState<LiveStatus>(() => ({
    compactedStateStr: props.compactedStateStr,
    monitors: props.monitors,
    groups: props.groups,
    page: props.page,
    maintenances: props.maintenances,
    maintenanceMonitorIds: props.maintenanceMonitorIds,
    monitorNames: props.monitorNames,
  }))

  const applySnapshot = useCallback((snapshot: StatusSnapshot) => {
    setLive((prev) => ({
      compactedStateStr: snapshot.stateStr ?? prev.compactedStateStr,
      monitors: snapshot.monitors ?? prev.monitors,
      groups: snapshot.groups ?? prev.groups,
      page: snapshot.page ?? prev.page,
      maintenances: snapshot.maintenances ?? prev.maintenances,
      maintenanceMonitorIds: snapshot.maintenanceMonitorIds ?? prev.maintenanceMonitorIds,
      monitorNames: snapshot.monitorNames ?? prev.monitorNames,
    }))
    setReady(true)
  }, [])

  // Poll for new data instead of ever reloading the whole page. When the
  // server-side load failed we start polling quickly so the page recovers on
  // its own as soon as the backend is reachable again.
  const { refresh } = useStatusRefresh({
    enabled: !props.unauthorized,
    initialFingerprint: props.fingerprint,
    initialDelayMs: props.loadError ? 3000 : 30000,
    onUpdate: applySnapshot,
  })

  const { page, monitors, groups, maintenances, maintenanceMonitorIds, monitorNames } = live

  useEffect(() => {
    applyTheme(page.theme)
  }, [page.theme])

  // Uncompacting is expensive, so only redo it when the state blob changes.
  const state = useMemo(
    () => new CompactedMonitorStateWrapper(live.compactedStateStr).uncompact(),
    [live.compactedStateStr]
  )

  if (props.unauthorized) {
    return (
      <Center style={{ minHeight: '60vh' }}>
        <Text fw={700}>401 · 该状态页需要访问密码</Text>
      </Center>
    )
  }

  if (!ready) {
    return (
      <>
        <Head>
          <title>{page.title}</title>
          <link rel="icon" href={page.favicon || '/favicon.png'} />
        </Head>
        <main className={inter.className}>
          <Header page={page} />
          <Center style={{ minHeight: '50vh', padding: '0 16px' }}>
            <Stack align="center" gap="xs" style={{ maxWidth: 420, textAlign: 'center' }}>
              <IconAlertTriangle style={{ width: 56, height: 56, color: '#d97706' }} />
              <Title order={3}>{t('Unable to load status data')}</Title>
              <Text c="dimmed">{t('The status page is temporarily unavailable. It will retry automatically.')}</Text>
              <Button variant="light" mt="sm" onClick={() => refresh()}>
                {t('Try again')}
              </Button>
            </Stack>
          </Center>
          <Footer page={page} />
        </main>
      </>
    )
  }

  // Specify monitorId in URL hash to view a specific monitor (can be used in iframe)
  const monitorId = typeof window !== 'undefined' ? window.location.hash.substring(1) : ''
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

function degradedProps(loadError: boolean): { props: Props } {
  return {
    props: {
      loadError,
      compactedStateStr: '',
      monitors: [],
      groups: [],
      page: DEFAULT_PAGE_SETTINGS,
      maintenances: [],
      maintenanceMonitorIds: [],
      monitorNames: {},
    },
  }
}

export async function getServerSideProps(context: any) {
  const env = process.env as any

  let data: Awaited<ReturnType<typeof loadStatusPageData>>
  try {
    data = await loadStatusPageData(env)
  } catch (err) {
    // Never let a slow/failing D1 call bubble up as an unhandled 500 page.
    console.error('[status] failed to load page data:', err)
    try {
      if (context?.res) context.res.statusCode = 503
    } catch {
      // ignore (edge runtime may not expose a writable response)
    }
    return degradedProps(true)
  }

  const { stateStr, monitors: monitorRows, maintenances, groups, page, security } = data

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
          page: DEFAULT_PAGE_SETTINGS,
          maintenances: [],
          maintenanceMonitorIds: [],
          monitorNames: {},
        },
      }
    }
  } else {
    // Public page: let the CDN keep the (client-rendered) HTML shell briefly so
    // bursts of visitors don't all hit the edge function.
    try {
      context?.res?.setHeader?.('Cache-Control', 'public, max-age=0, s-maxage=15, stale-while-revalidate=30')
    } catch {
      // ignore
    }
  }

  const now = Math.round(Date.now() / 1000)
  const monitors = monitorRows.map(toPublicMonitor)
  const monitorNames = buildMonitorNames(monitors)
  const maintenanceMonitorIds = computeMaintenanceMonitorIds(maintenances, now)
  const fingerprint = computeDataFingerprint({
    stateStr,
    monitors: monitorRows,
    maintenances,
    page,
    groups,
  })

  return {
    props: {
      compactedStateStr: stateStr,
      monitors,
      groups,
      page,
      maintenances,
      maintenanceMonitorIds,
      monitorNames,
      fingerprint,
    },
  }
}
