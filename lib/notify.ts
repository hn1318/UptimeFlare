// Notification channel implementations.
// NOTE: bundled by both the Cloudflare Worker and the Next.js app.

import type { NotificationChannel, NotificationSettings } from '../types/db'

export type NotifyMessage = {
  title: string
  body: string
  short?: string
  tags?: string[]
}

export type NotifyResult = {
  channel: string
  type: string
  ok: boolean
  status?: number
  error?: string
}

const DEFAULT_TIMEOUT_MS = 8000

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

function truncate(str: string, max: number): string {
  return str.length > max ? str.slice(0, max) : str
}

async function readError(resp: Response): Promise<string> {
  try {
    const text = await resp.text()
    return text.slice(0, 300)
  } catch {
    return ''
  }
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

async function hmacSha256Base64(key: string, message: string): Promise<string> {
  const enc = new TextEncoder()
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(message))
  let binary = ''
  const bytes = new Uint8Array(sig)
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

// ---------------------------------------------------------------------------
// Server酱 (Max / ³ / Turbo) — auto-detected from the SendKey prefix
// ---------------------------------------------------------------------------

export type ServerChanTarget = {
  url: string
  /** Authorization header value, only used by the Max API. */
  bearer?: string
  /** Max uses a JSON body, the legacy endpoints use form encoding. */
  json: boolean
  flavor: 'max' | 'sc3' | 'turbo'
}

/**
 * Resolve the push endpoint from a SendKey.
 * - Max:   `scx-<uid>-<key>`  -> https://<uid>.max.ft07.com/v1/send (Bearer auth)
 * - ³:     `sctp<uid>t<key>`  -> https://<uid>.push.ft07.com/send/<key>.send
 * - Turbo: `SCT<key>`         -> https://sctapi.ftqq.com/<key>.send
 */
export function resolveServerChan(sendKey: string): ServerChanTarget | null {
  const key = (sendKey || '').trim()
  if (!key) return null

  const max = /^scx-([^-]+)-(.+)$/.exec(key)
  if (max) {
    return {
      url: `https://${max[1]}.max.ft07.com/v1/send`,
      bearer: `Bearer ${key}`,
      json: true,
      flavor: 'max',
    }
  }

  const sc3 = /^sctp(\d+)t(.+)$/i.exec(key)
  if (sc3) {
    return {
      url: `https://${sc3[1]}.push.ft07.com/send/${sc3[2]}.send`,
      json: false,
      flavor: 'sc3',
    }
  }

  if (/^SCT/i.test(key)) {
    return { url: `https://sctapi.ftqq.com/${key}.send`, json: false, flavor: 'turbo' }
  }

  return null
}

async function sendServerChan(channel: NotificationChannel, msg: NotifyMessage) {
  const sendKey = String(channel.config?.sendKey || '')
  const target = resolveServerChan(sendKey)
  if (!target) {
    throw new Error(
      '无法识别的 SendKey，需为 scx-<uid>-<key>（Max）、sctp<uid>t<key>（³）或 SCT<key>（Turbo）'
    )
  }

  const title = truncate(msg.title, 100)
  const desp = truncate(msg.body, 32 * 1024)

  if (target.json) {
    const payload: Record<string, unknown> = { title, desp }
    if (msg.short) payload.short = truncate(msg.short, 200)
    if (msg.tags && msg.tags.length > 0) payload.tags = msg.tags.slice(0, 10)
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (target.bearer) headers.Authorization = target.bearer
    return fetchWithTimeout(target.url, { method: 'POST', headers, body: JSON.stringify(payload) })
  }

  const form = new URLSearchParams({ title, desp })
  return fetchWithTimeout(target.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  })
}

// ---------------------------------------------------------------------------
// Other channels
// ---------------------------------------------------------------------------

async function sendTelegram(channel: NotificationChannel, msg: NotifyMessage) {
  const token = String(channel.config?.botToken || '')
  const chatId = channel.config?.chatId
  if (!token || chatId === undefined || chatId === '') {
    throw new Error('缺少 botToken 或 chatId')
  }
  const base = String(channel.config?.apiBase || 'https://api.telegram.org').replace(/\/+$/, '')
  const text = `*${msg.title}*\n${msg.body}`
  return fetchWithTimeout(`${base}/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: channel.config?.parseMode || 'Markdown',
      disable_web_page_preview: true,
    }),
  })
}

async function sendBark(channel: NotificationChannel, msg: NotifyMessage) {
  const deviceKey = String(channel.config?.deviceKey || '')
  if (!deviceKey) throw new Error('缺少 deviceKey')
  const server = String(channel.config?.serverUrl || 'https://api.day.app').replace(/\/+$/, '')
  return fetchWithTimeout(`${server}/push`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      device_key: deviceKey,
      title: msg.title,
      body: msg.body,
      group: channel.config?.group || 'UptimeFlare',
      level: channel.config?.level || 'timeSensitive',
    }),
  })
}

async function sendWeCom(channel: NotificationChannel, msg: NotifyMessage) {
  const url = channel.config?.webhookUrl
    ? String(channel.config.webhookUrl)
    : channel.config?.key
      ? `https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=${channel.config.key}`
      : ''
  if (!url) throw new Error('缺少 webhookUrl 或 key')
  return fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      msgtype: 'text',
      text: { content: `${msg.title}\n${msg.body}` },
    }),
  })
}

async function sendDingTalk(channel: NotificationChannel, msg: NotifyMessage) {
  let url = channel.config?.webhookUrl
    ? String(channel.config.webhookUrl)
    : channel.config?.accessToken
      ? `https://oapi.dingtalk.com/robot/send?access_token=${channel.config.accessToken}`
      : ''
  if (!url) throw new Error('缺少 webhookUrl 或 accessToken')

  const secret = String(channel.config?.secret || '')
  if (secret) {
    const timestamp = Date.now()
    const sign = await hmacSha256Base64(secret, `${timestamp}\n${secret}`)
    url += `&timestamp=${timestamp}&sign=${encodeURIComponent(sign)}`
  }

  return fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      msgtype: 'text',
      text: { content: `${msg.title}\n${msg.body}` },
    }),
  })
}

async function sendFeishu(channel: NotificationChannel, msg: NotifyMessage) {
  const url = channel.config?.webhookUrl
    ? String(channel.config.webhookUrl)
    : channel.config?.token
      ? `https://open.feishu.cn/open-apis/bot/v2/hook/${channel.config.token}`
      : ''
  if (!url) throw new Error('缺少 webhookUrl 或 token')
  return fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      msg_type: 'text',
      content: { text: `${msg.title}\n${msg.body}` },
    }),
  })
}

async function sendDiscord(channel: NotificationChannel, msg: NotifyMessage) {
  const url = String(channel.config?.webhookUrl || '')
  if (!url) throw new Error('缺少 webhookUrl')
  return fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: `**${msg.title}**\n${msg.body}` }),
  })
}

async function sendSlack(channel: NotificationChannel, msg: NotifyMessage) {
  const url = String(channel.config?.webhookUrl || '')
  if (!url) throw new Error('缺少 webhookUrl')
  return fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `*${msg.title}*\n${msg.body}` }),
  })
}

function templatePayload(payload: any, message: string): any {
  if (payload === null || typeof payload !== 'object') return payload
  for (const key of Object.keys(payload)) {
    if (payload[key] === '$MSG') {
      payload[key] = message
    } else if (typeof payload[key] === 'object' && payload[key] !== null) {
      templatePayload(payload[key], message)
    }
  }
  return payload
}

async function sendGenericWebhook(channel: NotificationChannel, msg: NotifyMessage) {
  const url = String(channel.config?.url || '')
  if (!url) throw new Error('缺少 url')
  const payloadType = String(channel.config?.payloadType || 'json')
  const combined = `${msg.title}\n${msg.body}`
  const templated = templatePayload(
    JSON.parse(JSON.stringify(channel.config?.payload ?? {})),
    combined
  )

  let method = String(channel.config?.method || '')
  const headers = new Headers((channel.config?.headers as any) || undefined)
  let body: string | undefined
  let finalUrl = url

  if (payloadType === 'param') {
    method = method || 'GET'
    const u = new URL(url)
    for (const [k, v] of Object.entries(templated)) u.searchParams.append(k, String(v))
    finalUrl = u.toString()
  } else if (payloadType === 'x-www-form-urlencoded') {
    method = method || 'POST'
    if (!headers.get('content-type')) {
      headers.set('content-type', 'application/x-www-form-urlencoded')
    }
    body = new URLSearchParams(templated as any).toString()
  } else {
    method = method || 'POST'
    if (!headers.get('content-type')) headers.set('content-type', 'application/json')
    body = JSON.stringify(templated)
  }

  return fetchWithTimeout(
    finalUrl,
    { method, headers, body },
    Number(channel.config?.timeout) || DEFAULT_TIMEOUT_MS
  )
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

const SENDERS: Record<
  string,
  (channel: NotificationChannel, msg: NotifyMessage) => Promise<Response>
> = {
  serverchan: sendServerChan,
  telegram: sendTelegram,
  bark: sendBark,
  wecom: sendWeCom,
  dingtalk: sendDingTalk,
  feishu: sendFeishu,
  discord: sendDiscord,
  slack: sendSlack,
  webhook: sendGenericWebhook,
}

export const CHANNEL_TYPES = Object.keys(SENDERS)

/** Send a message to a single channel. Never throws: failures are returned. */
export async function sendToChannel(
  channel: NotificationChannel,
  msg: NotifyMessage
): Promise<NotifyResult> {
  const sender = SENDERS[channel.type]
  if (!sender) {
    return { channel: channel.name, type: channel.type, ok: false, error: '未知的通知渠道类型' }
  }
  try {
    const resp = await sender(channel, msg)
    if (!resp.ok) {
      const detail = await readError(resp)
      return {
        channel: channel.name,
        type: channel.type,
        ok: false,
        status: resp.status,
        error: detail || `HTTP ${resp.status}`,
      }
    }
    return { channel: channel.name, type: channel.type, ok: true, status: resp.status }
  } catch (e: any) {
    return {
      channel: channel.name,
      type: channel.type,
      ok: false,
      error: e?.message || String(e),
    }
  }
}

/** Fan out a message to every enabled channel. */
export async function notifyAll(
  settings: NotificationSettings,
  msg: NotifyMessage
): Promise<NotifyResult[]> {
  const channels = (settings.channels || []).filter((c) => c.enabled)
  if (channels.length === 0) return []
  const results: NotifyResult[] = []
  for (const channel of channels) {
    results.push(await sendToChannel(channel, msg))
  }
  return results
}

/** Build the human readable down/up message used by the worker. */
export function formatStatusChangeMessage(
  monitorName: string,
  isUp: boolean,
  timeIncidentStart: number,
  timeNow: number,
  reason: string,
  timeZone: string
): NotifyMessage {
  const formatter = new Intl.DateTimeFormat('en-US', {
    month: 'numeric',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  })
  const downMinutes = Math.round((timeNow - timeIncidentStart) / 60)
  const nowStr = formatter.format(new Date(timeNow * 1000))
  const startStr = formatter.format(new Date(timeIncidentStart * 1000))

  if (isUp) {
    return {
      title: `✅ ${monitorName} 已恢复`,
      body: `服务在中断 ${downMinutes} 分钟后恢复正常。\n恢复时间：${nowStr}`,
      short: `${monitorName} 已恢复`,
      tags: ['uptime', 'recovered'],
    }
  }
  if (timeNow === timeIncidentStart) {
    return {
      title: `🔴 ${monitorName} 不可用`,
      body: `服务在 ${nowStr} 无法访问。\n原因：${reason || '未指定'}`,
      short: `${monitorName} 不可用`,
      tags: ['uptime', 'down'],
    }
  }
  return {
    title: `🔴 ${monitorName} 仍在中断`,
    body: `服务自 ${startStr} 起无法访问（已持续 ${downMinutes} 分钟）。\n原因：${reason || '未指定'}`,
    short: `${monitorName} 仍在中断`,
    tags: ['uptime', 'down'],
  }
}
