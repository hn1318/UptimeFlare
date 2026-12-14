import { NextRequest } from 'next/server'
import {
  clearSessionCookie,
  cleanupSessions,
  createSession,
  deleteSession,
  getSessionUser,
  hashPassword,
  sessionCookie,
  verifyPassword,
} from '@/lib/auth'
import { ensureSeeded } from '@/lib/seed'
import { countUsers, createUser, getSecuritySettings, getUserByUsername, toPublicUser, touchUserLogin, writeAudit } from '@/lib/models'
import { clientIp, getEnv, getSessionToken, handleApiError, json, readJson } from '@/lib/http'

export const runtime = 'edge'

export default async function handler(req: NextRequest): Promise<Response> {
  try {
    const env = getEnv()
    await ensureSeeded(env)

    if (req.method === 'GET') {
      const token = getSessionToken(req)
      const user = token ? await getSessionUser(env, token) : null
      const userCount = await countUsers(env)
      return json({
        authenticated: !!user,
        user: user ? toPublicUser(user) : null,
        needsBootstrap: userCount === 0,
      })
    }

    if (req.method === 'DELETE') {
      const token = getSessionToken(req)
      if (token) await deleteSession(env, token)
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Set-Cookie': clearSessionCookie() },
      })
    }

    if (req.method !== 'POST') {
      return json({ error: 'Method not allowed' }, { status: 405 })
    }

    const body = await readJson<{
      action?: 'login' | 'bootstrap'
      username?: string
      password?: string
    }>(req)
    const username = (body.username || '').trim()
    const password = body.password || ''
    const ip = clientIp(req)

    if (!username || !password) {
      return json({ error: '请输入用户名和密码' }, { status: 400 })
    }
    if (username.length > 64 || password.length < 8) {
      return json({ error: '用户名最长 64 字符，密码至少 8 位' }, { status: 400 })
    }

    if (body.action === 'bootstrap') {
      const existing = await countUsers(env)
      if (existing > 0) {
        return json({ error: '已存在管理员账号，请直接登录' }, { status: 403 })
      }
      const hash = await hashPassword(password)
      const created = await createUser(env, username, hash, 'admin')
      const security = await getSecuritySettings(env)
      const session = await createSession(env, created.id, security.sessionTtlHours)
      await writeAudit(env, {
        username,
        action: 'bootstrap_admin',
        target: username,
        ip,
      })
      return new Response(JSON.stringify({ ok: true, user: created }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': sessionCookie(session.token, security.sessionTtlHours * 3600),
        },
      })
    }

    // --- login ---
    await cleanupSessions(env)
    const user = await getUserByUsername(env, username)
    const ok = user && !user.disabled && (await verifyPassword(password, user.passwordHash))
    if (!ok) {
      await writeAudit(env, {
        username,
        action: 'login_failed',
        target: username,
        ip,
      })
      return json({ error: '用户名或密码错误' }, { status: 401 })
    }

    const security = await getSecuritySettings(env)
    const session = await createSession(env, user!.id, security.sessionTtlHours)
    await touchUserLogin(env, user!.id)
    await writeAudit(env, { username, action: 'login', target: username, ip })

    return new Response(JSON.stringify({ ok: true, user: toPublicUser(user!) }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': sessionCookie(session.token, security.sessionTtlHours * 3600),
      },
    })
  } catch (err) {
    return handleApiError(err)
  }
}
