import { NextRequest } from 'next/server'
import {
  getGroups,
  getPageSettings,
  getSecuritySettings,
  getWorkerSettings,
  setSetting,
  SETTING_KEYS,
  writeAudit,
} from '@/lib/models'
import type { GroupDef, PageSettings, SecuritySettings, WorkerSettings } from '@/types/db'
import {
  BadRequest,
  clientIp,
  getEnv,
  handleApiError,
  json,
  readJson,
  requireAdmin,
  requireWriteAdmin,
} from '@/lib/http'

export const runtime = 'edge'

const ALLOWED_KEYS = ['page', 'groups', 'security', 'worker'] as const
type AllowedKey = (typeof ALLOWED_KEYS)[number]

function validatePage(page: PageSettings) {
  if (!page.title || !page.title.trim()) throw new BadRequest('页面标题不能为空')
  if (!Array.isArray(page.links)) throw new BadRequest('links 必须是数组')
  for (const link of page.links) {
    if (!link.link || !link.label) throw new BadRequest('导航链接需要同时填写地址和名称')
  }
}

function validateGroups(groups: GroupDef[]) {
  if (!Array.isArray(groups)) throw new BadRequest('groups 必须是数组')
  const keys = new Set<string>()
  for (const g of groups) {
    if (!g.key || !g.name) throw new BadRequest('分组需要 key 和名称')
    if (keys.has(g.key)) throw new BadRequest(`分组 key 重复：${g.key}`)
    keys.add(g.key)
  }
}

function validateSecurity(security: SecuritySettings) {
  const ttl = Number(security.sessionTtlHours)
  if (!Number.isFinite(ttl) || ttl < 1 || ttl > 8760) {
    throw new BadRequest('登录有效期需在 1 ~ 8760 小时之间')
  }
  if (security.statusPagePassword && security.statusPagePassword.length < 3) {
    throw new BadRequest('状态页密码至少 3 个字符')
  }
}

function validateWorker(worker: WorkerSettings) {
  const m = Number(worker.kvWriteCooldownMinutes)
  if (!Number.isFinite(m) || m < 0 || m > 60) {
    throw new BadRequest('状态写入间隔需在 0 ~ 60 分钟之间')
  }
}

export default async function handler(req: NextRequest): Promise<Response> {
  try {
    const env = getEnv()

    if (req.method === 'GET') {
      const auth = await requireAdmin(req)
      if ('response' in auth) return auth.response
      const [page, groups, security, worker] = await Promise.all([
        getPageSettings(env),
        getGroups(env),
        getSecuritySettings(env),
        getWorkerSettings(env),
      ])
      return json({ page, groups, security, worker })
    }

    if (req.method !== 'PUT') {
      return json({ error: 'Method not allowed' }, { status: 405 })
    }

    const auth = await requireWriteAdmin(req)
    if ('response' in auth) return auth.response

    const key = req.nextUrl.searchParams.get('key') as AllowedKey | null
    if (!key || !ALLOWED_KEYS.includes(key)) {
      return json({ error: `key 必须是 ${ALLOWED_KEYS.join(' / ')}` }, { status: 400 })
    }

    const body = await readJson<any>(req)
    const ip = clientIp(req)

    if (key === 'page') {
      validatePage(body)
    } else if (key === 'groups') {
      validateGroups(body)
    } else if (key === 'security') {
      validateSecurity(body)
    } else {
      validateWorker(body)
    }

    await setSetting(env, SETTING_KEYS[key], body)
    await writeAudit(env, {
      username: auth.user.username,
      action: `update_${key}_settings`,
      ip,
    })
    return json({ ok: true })
  } catch (err) {
    return handleApiError(err)
  }
}
