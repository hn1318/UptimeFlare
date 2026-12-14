import { NextRequest } from 'next/server'
import {
  deleteMaintenance,
  deriveMaintenanceStatus,
  getMaintenance,
  listMaintenances,
  saveMaintenance,
  writeAudit,
} from '@/lib/models'
import { MAINTENANCE_STATUSES, type MaintenanceInput } from '@/types/db'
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

function validate(input: MaintenanceInput) {
  if (!input.title || !input.title.trim()) throw new BadRequest('标题不能为空')
  if (input.start === undefined || input.start === null || input.start === '') {
    throw new BadRequest('开始时间不能为空')
  }
  if (input.status && !MAINTENANCE_STATUSES.includes(input.status)) {
    throw new BadRequest(`维护状态必须是 ${MAINTENANCE_STATUSES.join(' / ')}`)
  }
}

export default async function handler(req: NextRequest): Promise<Response> {
  try {
    const env = getEnv()
    const idParam = req.nextUrl.searchParams.get('id')
    const id = idParam ? Number(idParam) : null
    const now = Math.round(Date.now() / 1000)

    if (req.method === 'GET') {
      const auth = await requireAdmin(req)
      if ('response' in auth) return auth.response
      const maintenances = (await listMaintenances(env)).map((m) => ({
        ...m,
        derivedStatus: deriveMaintenanceStatus(m, now),
      }))
      return json({ maintenances })
    }

    const auth = await requireWriteAdmin(req)
    if ('response' in auth) return auth.response
    const ip = clientIp(req)

    if (req.method === 'POST') {
      const body = await readJson<MaintenanceInput>(req)
      validate(body)
      const saved = await saveMaintenance(env, body)
      await writeAudit(env, {
        username: auth.user.username,
        action: 'create_maintenance',
        target: String(saved.id),
        detail: { title: saved.title, start: saved.start },
        ip,
      })
      return json({ maintenance: saved }, { status: 201 })
    }

    if (req.method === 'PUT') {
      if (!id || !Number.isFinite(id)) return json({ error: '缺少 id' }, { status: 400 })
      const existing = await getMaintenance(env, id)
      if (!existing) return json({ error: '维护计划不存在' }, { status: 404 })
      const body = await readJson<MaintenanceInput>(req)
      validate(body)
      const saved = await saveMaintenance(env, body, id)
      await writeAudit(env, {
        username: auth.user.username,
        action: 'update_maintenance',
        target: String(id),
        detail: { title: saved.title },
        ip,
      })
      return json({ maintenance: saved })
    }

    if (req.method === 'DELETE') {
      if (!id || !Number.isFinite(id)) return json({ error: '缺少 id' }, { status: 400 })
      await deleteMaintenance(env, id)
      await writeAudit(env, {
        username: auth.user.username,
        action: 'delete_maintenance',
        target: String(id),
        ip,
      })
      return json({ ok: true })
    }

    return json({ error: 'Method not allowed' }, { status: 405 })
  } catch (err) {
    return handleApiError(err)
  }
}
