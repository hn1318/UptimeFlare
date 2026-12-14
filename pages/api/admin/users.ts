import { NextRequest } from 'next/server'
import { hashPassword } from '@/lib/auth'
import {
  countUsers,
  createUser,
  deleteUser,
  getUserById,
  getUserByUsername,
  listUsers,
  updateUser,
  writeAudit,
} from '@/lib/models'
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

export default async function handler(req: NextRequest): Promise<Response> {
  try {
    const env = getEnv()
    const idParam = req.nextUrl.searchParams.get('id')
    const id = idParam ? Number(idParam) : null

    if (req.method === 'GET') {
      const auth = await requireAdmin(req)
      if ('response' in auth) return auth.response
      return json({ users: await listUsers(env) })
    }

    const auth = await requireWriteAdmin(req)
    if ('response' in auth) return auth.response
    const ip = clientIp(req)

    if (req.method === 'POST') {
      const body = await readJson<{
        username?: string
        password?: string
        role?: 'admin' | 'viewer'
      }>(req)
      const username = (body.username || '').trim()
      const password = body.password || ''
      if (!username) throw new BadRequest('用户名不能为空')
      if (username.length > 64) throw new BadRequest('用户名最长 64 字符')
      if (password.length < 8) throw new BadRequest('密码至少 8 位')
      const role = body.role === 'viewer' ? 'viewer' : 'admin'

      if (await getUserByUsername(env, username)) {
        return json({ error: '用户名已存在' }, { status: 409 })
      }

      const created = await createUser(env, username, await hashPassword(password), role)
      await writeAudit(env, {
        username: auth.user.username,
        action: 'create_user',
        target: username,
        detail: { role },
        ip,
      })
      return json({ user: created }, { status: 201 })
    }

    if (req.method === 'PUT') {
      if (!id || !Number.isFinite(id)) return json({ error: '缺少 id' }, { status: 400 })
      const existing = await getUserById(env, id)
      if (!existing) return json({ error: '用户不存在' }, { status: 404 })

      const body = await readJson<{
        password?: string
        role?: 'admin' | 'viewer'
        disabled?: boolean
      }>(req)

      // Do not allow locking yourself out
      if (id === auth.user.id && (body.disabled === true || body.role === 'viewer')) {
        return json({ error: '不能禁用或降级当前登录的账号' }, { status: 400 })
      }

      const patch: { passwordHash?: string; role?: 'admin' | 'viewer'; disabled?: boolean } = {}
      if (body.password) {
        if (body.password.length < 8) return json({ error: '密码至少 8 位' }, { status: 400 })
        patch.passwordHash = await hashPassword(body.password)
      }
      if (body.role) patch.role = body.role === 'viewer' ? 'viewer' : 'admin'
      if (body.disabled !== undefined) patch.disabled = !!body.disabled

      const updated = await updateUser(env, id, patch)
      await writeAudit(env, {
        username: auth.user.username,
        action: 'update_user',
        target: existing.username,
        detail: { role: patch.role, disabled: patch.disabled, passwordChanged: !!patch.passwordHash },
        ip,
      })
      return json({ user: updated })
    }

    if (req.method === 'DELETE') {
      if (!id || !Number.isFinite(id)) return json({ error: '缺少 id' }, { status: 400 })
      if (id === auth.user.id) {
        return json({ error: '不能删除当前登录的账号' }, { status: 400 })
      }
      const existing = await getUserById(env, id)
      if (!existing) return json({ error: '用户不存在' }, { status: 404 })

      const total = await countUsers(env)
      if (total <= 1) {
        return json({ error: '至少需要保留一个账号' }, { status: 400 })
      }

      await deleteUser(env, id)
      await writeAudit(env, {
        username: auth.user.username,
        action: 'delete_user',
        target: existing.username,
        ip,
      })
      return json({ ok: true })
    }

    return json({ error: 'Method not allowed' }, { status: 405 })
  } catch (err) {
    return handleApiError(err)
  }
}
