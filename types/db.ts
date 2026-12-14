// Shared types for the admin-managed (database-backed) configuration.
// NOTE: this file is bundled by BOTH the Cloudflare Worker and the Next.js app,
// so it must not import anything from `next/*` or use the `@/` alias.

/** Minimal env shape needed by the data layer. */
export type DbEnv = {
  UPTIMEFLARE_D1: D1Database
}

// ---------------------------------------------------------------------------
// Status enums exposed by /summary.json (Instatus compatible)
// ---------------------------------------------------------------------------

export type PageStatus = 'UP' | 'HASISSUES' | 'UNDERMAINTENANCE'

export type IncidentStatus = 'INVESTIGATING' | 'IDENTIFIED' | 'MONITORING' | 'RESOLVED'

export type MaintenanceStatus = 'NOTSTARTEDYET' | 'INPROGRESS' | 'COMPLETED'

export const INCIDENT_STATUSES: IncidentStatus[] = [
  'INVESTIGATING',
  'IDENTIFIED',
  'MONITORING',
  'RESOLVED',
]

export const MAINTENANCE_STATUSES: MaintenanceStatus[] = [
  'NOTSTARTEDYET',
  'INPROGRESS',
  'COMPLETED',
]

// ---------------------------------------------------------------------------
// Monitors
// ---------------------------------------------------------------------------

/** A monitor as stored in the `monitors` table (camelCase form). */
export type MonitorRow = {
  id: string
  name: string
  method: string
  target: string
  tooltip?: string | null
  statusPageLink?: string | null
  hideLatencyChart: boolean
  expectedCodes?: number[] | null
  timeout?: number | null
  headers?: Record<string, string | number> | null
  body?: string | null
  responseKeyword?: string | null
  responseForbiddenKeyword?: string | null
  checkProxy?: string | null
  checkProxyFallback?: boolean | null
  groupKey?: string | null
  sortOrder: number
  enabled: boolean
  createdAt: number
  updatedAt: number
}

/** Payload accepted when creating/updating a monitor from the admin UI. */
export type MonitorInput = {
  id?: string
  name: string
  method?: string
  target: string
  tooltip?: string | null
  statusPageLink?: string | null
  hideLatencyChart?: boolean
  expectedCodes?: number[] | null
  timeout?: number | null
  headers?: Record<string, string | number> | null
  body?: string | null
  responseKeyword?: string | null
  responseForbiddenKeyword?: string | null
  checkProxy?: string | null
  checkProxyFallback?: boolean | null
  groupKey?: string | null
  sortOrder?: number
  enabled?: boolean
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export type PageLink = {
  link: string
  label: string
  highlight?: boolean
}

export type PageSettings = {
  title: string
  description?: string
  logo?: string
  favicon?: string
  links: PageLink[]
  customFooter?: string
  customCss?: string
  theme?: 'auto' | 'light' | 'dark'
  showLatencyChart?: boolean
  showUptimeBars?: boolean
  showOverallUptime?: boolean
  hideIncidentHistory?: boolean
  maintenances?: {
    upcomingColor?: string
  }
}

export type GroupDef = {
  key: string
  name: string
  icon: string
  order: number
  description?: string
}

export type ChannelType =
  | 'serverchan'
  | 'telegram'
  | 'bark'
  | 'wecom'
  | 'dingtalk'
  | 'feishu'
  | 'discord'
  | 'slack'
  | 'webhook'

export type NotificationChannel = {
  id: string
  name: string
  type: ChannelType
  enabled: boolean
  /** Channel specific options, see lib/notify.ts for the accepted keys. */
  config: Record<string, any>
}

export type NotificationSettings = {
  timeZone: string
  gracePeriod?: number
  skipNotificationIds: string[]
  skipErrorChangeNotification?: boolean
  channels: NotificationChannel[]
}

export type SecuritySettings = {
  /** When set, the public status page + public APIs require HTTP Basic auth. */
  statusPagePassword?: string | null
  sessionTtlHours: number
  /** When false, /summary.json requires the same auth as the status page. */
  summaryPublic: boolean
}

export type WorkerSettings = {
  kvWriteCooldownMinutes: number
}

// ---------------------------------------------------------------------------
// Incidents & maintenances
// ---------------------------------------------------------------------------

export type IncidentRow = {
  id: number
  monitorId?: string | null
  source: 'manual' | 'auto'
  title: string
  body: string
  status: IncidentStatus
  startedAt: number
  updatedAt: number
  resolvedAt?: number | null
}

export type IncidentInput = {
  monitorId?: string | null
  title: string
  body?: string
  status?: IncidentStatus
  startedAt?: number
}

export type MaintenanceRow = {
  id: number
  title: string
  body: string
  monitorIds: string[]
  start: number
  end?: number | null
  color?: string | null
  /** Explicit override; when null the status is derived from start/end. */
  status?: MaintenanceStatus | null
  createdAt: number
  updatedAt: number
}

export type MaintenanceInput = {
  title: string
  body?: string
  monitorIds?: string[]
  start: number | string
  end?: number | string | null
  color?: string | null
  status?: MaintenanceStatus | null
}

// ---------------------------------------------------------------------------
// Admin users
// ---------------------------------------------------------------------------

export type AdminUserRow = {
  id: number
  username: string
  passwordHash: string
  role: 'admin' | 'viewer'
  disabled: boolean
  createdAt: number
  lastLoginAt?: number | null
}

export type PublicAdminUser = Omit<AdminUserRow, 'passwordHash'>

// ---------------------------------------------------------------------------
// summary.json payload
// ---------------------------------------------------------------------------

export type SummaryIncidentUpdate = {
  id: string
  message: string
  started: string
  status: IncidentStatus
}

export type SummaryIncident = {
  id: string
  name: string
  started: string
  status: IncidentStatus
  impact: 'MAJOROUTAGE' | 'PARTIALOUTAGE' | 'DEGRADEDPERFORMANCE' | 'MAINTENANCE'
  resolved: boolean
  updates: SummaryIncidentUpdate[]
}

export type SummaryMaintenance = {
  id: string
  name: string
  start: string
  end: string | null
  status: MaintenanceStatus
  duration: string
  body: string
  monitors: string[]
  updates: []
}

export type SummaryComponent = {
  id: string
  name: string
  group: string | null
  status: PageStatus
  up: boolean
  latency: number | null
  location: string | null
  uptime: number | null
  message: string | null
}

export type SummaryPayload = {
  page: {
    name: string
    url: string
    status: PageStatus
    updatedAt: string
  }
  activeIncidents: SummaryIncident[]
  activeMaintenances: SummaryMaintenance[]
  components: SummaryComponent[]
  generatedAt: string
}

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

export const DEFAULT_PAGE_SETTINGS: PageSettings = {
  title: 'UptimeFlare Status',
  description: '',
  logo: '',
  favicon: '',
  links: [],
  customFooter: '',
  customCss: '',
  theme: 'auto',
  showLatencyChart: true,
  showUptimeBars: true,
  showOverallUptime: true,
  hideIncidentHistory: false,
  maintenances: { upcomingColor: 'gray' },
}

export const DEFAULT_GROUPS: GroupDef[] = [
  { key: 'public', name: 'Public', icon: 'globe', order: 0 },
  { key: 'private', name: 'Private', icon: 'lock', order: 1 },
]

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  timeZone: 'Asia/Shanghai',
  gracePeriod: 5,
  skipNotificationIds: [],
  skipErrorChangeNotification: false,
  channels: [],
}

export const DEFAULT_SECURITY_SETTINGS: SecuritySettings = {
  statusPagePassword: null,
  sessionTtlHours: 168,
  summaryPublic: true,
}

export const DEFAULT_WORKER_SETTINGS: WorkerSettings = {
  kvWriteCooldownMinutes: 3,
}
