import { NextRequest } from 'next/server'
import { deleteMonitor, getMonitor, listMonitors, saveMonitor, writeAudit } from '@/lib/models'
import type { MonitorInput } from '@/types/db'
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

function validate(input: MonitorInput) {
  if (!input.name || !input.name.trim()) throw new BadRequest('名称不能为空')
  if (!input.target || !input.target.trim()) throw new BadRequest('检测地址不能为空')
  const method = (input.method || 'GET').toUpperCase()
  const allowed = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']
  if (!allowed.includes(method)) throw new BadRequest(`不支持的请求方法：${method}`)
  if (input.timeout !== null && input.timeout !== undefined) {
    const t = Number(input.timeout)
    if (!Number.isFinite(t) || t <= 0 || t > 120000) {
      throw new BadRequest('超时时间需在 1 ~ 120000 毫秒之间')
    }
  }
}

export default async function handler(req: NextRequest): Promise<Response> {
  try {
    const env = getEnv()
    const id = req.nextUrl.searchParams.get('id')

    if (req.method === 'GET') {
      const auth = await requireAdmin(req)
      if ('response' in auth) return auth.response
      const monitors = await listMonitors(env)
      return json({ monitors })
    }

    const auth = await requireWriteAdmin(req)
    if ('response' in auth) return auth.response
    const ip = clientIp(req)

    if (req.method === 'POST') {
      const body = await readJson<MonitorInput>(req)
      validate(body)
      const saved = await saveMonitor(env, body)
      await writeAudit(env, {
        username: auth.user.username,
        action: 'create_monitor',
        target: saved.id,
        detail: { name: saved.name, target: saved.target },
        ip,
      })
      return json({ monitor: saved }, { status: 201 })
    }

    if (req.method === 'PUT') {
      if (!id) return json({ error: '缺少 id' }, { status: 400 })
      const existing = await getMonitor(env, id)
      if (!existing) return json({ error: '监控项不存在' }, { status: 404 })
      const body = await readJson<MonitorInput>(req)
      validate(body)
      const saved = await saveMonitor(env, { ...body, id })
      await writeAudit(env, {
        username: auth.user.username,
        action: 'update_monitor',
        target: id,
        detail: { name: saved.name, target: saved.target, enabled: saved.enabled },
        ip,
      })
      return json({ monitor: saved })
    }

    if (req.method === 'DELETE') {
      if (!id) return json({ error: '缺少 id' }, { status: 400 })
      await deleteMonitor(env, id)
      await writeAudit(env, {
        username: auth.user.username,
        action: 'delete_monitor',
        target: id,
        ip,
      })
      return json({ ok: true })
    }

    return json({ error: 'Method not allowed' }, { status: 405 })
  } catch (err) {
    return handleApiError(err)
  }
}
