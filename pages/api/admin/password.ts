import { NextRequest } from 'next/server'
import { hashPassword, verifyPassword } from '@/lib/auth'
import { getUserById, updateUser, writeAudit } from '@/lib/models'
import {
  BadRequest,
  clientIp,
  getEnv,
  handleApiError,
  json,
  readJson,
  requireWriteAdmin,
} from '@/lib/http'

export const runtime = 'edge'

export default async function handler(req: NextRequest): Promise<Response> {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 })
  }

  try {
    const env = getEnv()
    const auth = await requireWriteAdmin(req)
    if ('response' in auth) return auth.response

    const body = await readJson<{ currentPassword?: string; newPassword?: string }>(req)
    const current = body.currentPassword || ''
    const next = body.newPassword || ''

    if (!current || !next) throw new BadRequest('请填写当前密码和新密码')
    if (next.length < 8) throw new BadRequest('新密码至少 8 位')

    const user = await getUserById(env, auth.user.id)
    if (!user) return json({ error: '用户不存在' }, { status: 404 })

    if (!(await verifyPassword(current, user.passwordHash))) {
      await writeAudit(env, {
        username: user.username,
        action: 'change_password_failed',
        ip: clientIp(req),
      })
      return json({ error: '当前密码不正确' }, { status: 401 })
    }

    await updateUser(env, user.id, { passwordHash: await hashPassword(next) })
    await writeAudit(env, {
      username: user.username,
      action: 'change_password',
      ip: clientIp(req),
    })
    return json({ ok: true })
  } catch (err) {
    return handleApiError(err)
  }
}
