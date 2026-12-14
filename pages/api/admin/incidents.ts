import { NextRequest } from 'next/server'
import {
  createIncident,
  deleteIncident,
  getIncident,
  listIncidents,
  updateIncident,
  writeAudit,
} from '@/lib/models'
import { INCIDENT_STATUSES, type IncidentInput, type IncidentStatus } from '@/types/db'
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

function validate(input: IncidentInput) {
  if (!input.title || !input.title.trim()) throw new BadRequest('标题不能为空')
  if (input.status && !INCIDENT_STATUSES.includes(input.status)) {
    throw new BadRequest(`事件状态必须是 ${INCIDENT_STATUSES.join(' / ')}`)
  }
}

export default async function handler(req: NextRequest): Promise<Response> {
  try {
    const env = getEnv()
    const idParam = req.nextUrl.searchParams.get('id')
    const id = idParam ? Number(idParam) : null

    if (req.method === 'GET') {
      const auth = await requireAdmin(req)
      if ('response' in auth) return auth.response
      const incidents = await listIncidents(env, { limit: 200 })
      return json({ incidents })
    }

    const auth = await requireWriteAdmin(req)
    if ('response' in auth) return auth.response
    const ip = clientIp(req)

    if (req.method === 'POST') {
      const body = await readJson<IncidentInput>(req)
      validate(body)
      const created = await createIncident(env, body)
      await writeAudit(env, {
        username: auth.user.username,
        action: 'create_incident',
        target: String(created.id),
        detail: { title: created.title, status: created.status },
        ip,
      })
      return json({ incident: created }, { status: 201 })
    }

    if (req.method === 'PUT') {
      if (!id || !Number.isFinite(id)) return json({ error: '缺少 id' }, { status: 400 })
      const body = await readJson<Partial<IncidentInput>>(req)
      if (body.status && !INCIDENT_STATUSES.includes(body.status as IncidentStatus)) {
        return json({ error: `事件状态必须是 ${INCIDENT_STATUSES.join(' / ')}` }, { status: 400 })
      }
      const updated = await updateIncident(env, id, body)
      if (!updated) return json({ error: '事件不存在' }, { status: 404 })
      await writeAudit(env, {
        username: auth.user.username,
        action: 'update_incident',
        target: String(id),
        detail: { status: updated.status },
        ip,
      })
      return json({ incident: updated })
    }

    if (req.method === 'DELETE') {
      if (!id || !Number.isFinite(id)) return json({ error: '缺少 id' }, { status: 400 })
      const existing = await getIncident(env, id)
      if (!existing) return json({ error: '事件不存在' }, { status: 404 })
      await deleteIncident(env, id)
      await writeAudit(env, {
        username: auth.user.username,
        action: 'delete_incident',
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
