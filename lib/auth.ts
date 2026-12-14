// Password hashing and session management (runtime agnostic: Worker + Next edge).
// NOTE: no `next/*` imports, no `@/` alias.

import type { AdminUserRow, DbEnv } from '../types/db'
import { ensureSchema, nowSec } from './db'
import { getUserById } from './models'

export const SESSION_COOKIE = 'uf_session'
const PBKDF2_ITERATIONS = 100000
const KEY_LENGTH_BITS = 256

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  let out = ''
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0')
  return out
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return toHex(bytes)
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const enc = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    keyMaterial,
    KEY_LENGTH_BITS
  )
  return toHex(bits)
}

/** Format: `pbkdf2$<iterations>$<saltHex>$<hashHex>` */
export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)
  const hash = await derive(password, salt, PBKDF2_ITERATIONS)
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toHex(salt)}$${hash}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = (stored || '').split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false
  const iterations = Number(parts[1])
  if (!Number.isFinite(iterations) || iterations <= 0) return false
  let salt: Uint8Array
  try {
    salt = fromHex(parts[2])
  } catch {
    return false
  }
  const expected = parts[3]
  const actual = await derive(password, salt, iterations)
  if (actual.length !== expected.length) return false
  // Constant time comparison
  let diff = 0
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i)
  return diff === 0
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export async function createSession(
  env: DbEnv,
  userId: number,
  ttlHours: number
): Promise<{ token: string; expiresAt: number }> {
  await ensureSchema(env)
  const token = randomHex(32)
  const now = nowSec()
  const expiresAt = now + Math.max(1, ttlHours) * 3600
  await env.UPTIMEFLARE_D1.prepare(
    'INSERT INTO admin_sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
  )
    .bind(token, userId, now, expiresAt)
    .run()
  return { token, expiresAt }
}

export async function getSessionUser(env: DbEnv, token: string): Promise<AdminUserRow | null> {
  if (!token) return null
  await ensureSchema(env)
  const row = await env.UPTIMEFLARE_D1.prepare(
    'SELECT user_id, expires_at FROM admin_sessions WHERE token = ?'
  )
    .bind(token)
    .first<{ user_id: number; expires_at: number }>()
  if (!row) return null
  if (Number(row.expires_at) < nowSec()) {
    await deleteSession(env, token)
    return null
  }
  const user = await getUserById(env, Number(row.user_id))
  if (!user || user.disabled) return null
  return user
}

export async function deleteSession(env: DbEnv, token: string): Promise<void> {
  if (!token) return
  await ensureSchema(env)
  await env.UPTIMEFLARE_D1.prepare('DELETE FROM admin_sessions WHERE token = ?').bind(token).run()
}

/** Drop expired sessions. Cheap enough to run on login. */
export async function cleanupSessions(env: DbEnv): Promise<void> {
  await ensureSchema(env)
  await env.UPTIMEFLARE_D1.prepare('DELETE FROM admin_sessions WHERE expires_at < ?')
    .bind(nowSec())
    .run()
}

// ---------------------------------------------------------------------------
// Cookies (plain string helpers so they work in any runtime)
// ---------------------------------------------------------------------------

export function parseCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const key = part.slice(0, idx).trim()
    if (key === name) return decodeURIComponent(part.slice(idx + 1).trim())
  }
  return null
}

export function sessionCookie(token: string, maxAgeSeconds: number): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
}

// ---------------------------------------------------------------------------
// HTTP Basic auth for the public status page
// ---------------------------------------------------------------------------

/** Returns true when the request carries valid Basic credentials. */
export function checkBasicAuth(authHeader: string | null, password: string): boolean {
  if (!authHeader) return false
  const expected = 'Basic ' + btoa(password)
  if (authHeader.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= authHeader.charCodeAt(i) ^ expected.charCodeAt(i)
  return diff === 0
}
