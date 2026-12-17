// Next.js specific helpers for API routes and pages.
// NOTE: this file imports `next/server` and must NOT be imported by the Worker.

import { NextRequest } from 'next/server'
import type { AdminUserRow, DbEnv, SecuritySettings } from '../types/db'
import { checkBasicAuth, getSessionUser, parseCookie, SESSION_COOKIE } from './auth'
import { getSecuritySettings } from './models'

export function getEnv(): DbEnv {
  // next-on-pages exposes the Cloudflare bindings through process.env
  return process.env as any as DbEnv
}

export const JSON_HEADERS = {
  'Content-Type': 'application/json',
}

export function json(data: unknown, init?: { status?: number; headers?: Record<string, string> }): Response {
  return new Response(JSON.stringify(data), {
    status: init?.status ?? 200,
    headers: { ...JSON_HEADERS, ...(init?.headers ?? {}) },
  })
}

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
}

export function clientIp(req: NextRequest): string | null {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    null
  )
}

export async function readJson<T = any>(req: NextRequest): Promise<T> {
  try {
    return (await req.json()) as T
  } catch {
    throw new BadRequest('请求体不是合法的 JSON')
  }
}

export class BadRequest extends Error {
  status = 400
  constructor(message: string) {
    super(message)
  }
}

export function getSessionToken(req: NextRequest): string | null {
  // NextRequest exposes parsed cookies, fall back to the raw header.
  const fromNext = req.cookies?.get(SESSION_COOKIE)?.value
  if (fromNext) return fromNext
  return parseCookie(req.headers.get('cookie'), SESSION_COOKIE)
}

export type AuthResult = { user: AdminUserRow } | { response: Response }

/** Require a valid admin session; otherwise return a 401 response. */
export async function requireAdmin(req: NextRequest): Promise<AuthResult> {
  const token = getSessionToken(req)
  if (!token) {
    return { response: json({ error: '未登录' }, { status: 401 }) }
  }
  const user = await getSessionUser(getEnv(), token)
  if (!user) {
    return { response: json({ error: '登录已失效，请重新登录' }, { status: 401 }) }
  }
  return { user }
}

/** Require an admin (write) role. */
export async function requireWriteAdmin(req: NextRequest): Promise<AuthResult> {
  const result = await requireAdmin(req)
  if ('response' in result) return result
  if (result.user.role !== 'admin') {
    return { response: json({ error: '只读账号无权执行此操作' }, { status: 403 }) }
  }
  return result
}

/**
 * Public status page protection (HTTP Basic).
 * Returns a 401 response when the configured password is missing/wrong.
 */
export async function guardStatusPage(req: NextRequest): Promise<Response | null> {
  const security: SecuritySettings = await getSecuritySettings(getEnv())
  const password = security.statusPagePassword
  if (!password) return null
  if (checkBasicAuth(req.headers.get('authorization'), password)) return null
  return new Response(JSON.stringify({ code: 401, message: 'Not authenticated' }), {
    status: 401,
    headers: {
      'Content-Type': 'application/json',
      'WWW-Authenticate': 'Basic realm="UptimeFlare"',
    },
  })
}

export function handleApiError(err: unknown): Response {
  if (err instanceof BadRequest) {
    return json({ error: err.message }, { status: 400 })
  }
  if (err instanceof Error && err.name === 'DataTimeoutError') {
    console.error('API timeout:', err)
    return json({ error: 'Request timed out, please try again', code: 'TIMEOUT' }, { status: 504 })
  }
  const message = err instanceof Error ? err.message : String(err)
  console.error('API error:', err)
  return json({ error: message }, { status: 500 })
}
