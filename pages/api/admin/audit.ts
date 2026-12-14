import { NextRequest } from 'next/server'
import { listAudit } from '@/lib/models'
import { getEnv, handleApiError, json, requireAdmin } from '@/lib/http'

export const runtime = 'edge'

export default async function handler(req: NextRequest): Promise<Response> {
  if (req.method !== 'GET') {
    return json({ error: 'Method not allowed' }, { status: 405 })
  }

  try {
    const auth = await requireAdmin(req)
    if ('response' in auth) return auth.response

    const limitParam = Number(req.nextUrl.searchParams.get('limit') ?? 100)
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 500) : 100
    return json({ entries: await listAudit(getEnv(), limit) })
  } catch (err) {
    return handleApiError(err)
  }
}
