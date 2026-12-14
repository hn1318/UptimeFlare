import { NextRequest } from 'next/server'
import { getNotificationSettings, setSetting, SETTING_KEYS, writeAudit } from '@/lib/models'
import { CHANNEL_TYPES, sendToChannel, type NotifyMessage } from '@/lib/notify'
import type { NotificationChannel, NotificationSettings } from '@/types/db'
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

function validateChannel(channel: NotificationChannel, index: number) {
  if (!channel.name || !channel.name.trim()) {
    throw new BadRequest(`第 ${index + 1} 个渠道缺少名称`)
  }
  if (!CHANNEL_TYPES.includes(channel.type)) {
    throw new BadRequest(`第 ${index + 1} 个渠道类型不支持：${channel.type}`)
  }
  if (!channel.id) {
    throw new BadRequest(`第 ${index + 1} 个渠道缺少 id`)
  }
}

function validate(settings: NotificationSettings) {
  if (!Array.isArray(settings.channels)) throw new BadRequest('channels 必须是数组')
  const ids = new Set<string>()
  settings.channels.forEach((c, i) => {
    validateChannel(c, i)
    if (ids.has(c.id)) throw new BadRequest(`渠道 id 重复：${c.id}`)
    ids.add(c.id)
  })
  if (settings.gracePeriod !== undefined && settings.gracePeriod !== null) {
    const g = Number(settings.gracePeriod)
    if (!Number.isFinite(g) || g < 0 || g > 1440) {
      throw new BadRequest('宽限期需在 0 ~ 1440 分钟之间')
    }
  }
}

export default async function handler(req: NextRequest): Promise<Response> {
  try {
    const env = getEnv()

    if (req.method === 'GET') {
      const auth = await requireAdmin(req)
      if ('response' in auth) return auth.response
      const settings = await getNotificationSettings(env)
      return json({ settings, channelTypes: CHANNEL_TYPES })
    }

    const auth = await requireWriteAdmin(req)
    if ('response' in auth) return auth.response
    const ip = clientIp(req)

    if (req.method === 'PUT') {
      const body = await readJson<NotificationSettings>(req)
      validate(body)
      await setSetting(env, SETTING_KEYS.notification, body)
      await writeAudit(env, {
        username: auth.user.username,
        action: 'update_notification',
        detail: { channels: body.channels.map((c) => ({ id: c.id, type: c.type, enabled: c.enabled })) },
        ip,
      })
      return json({ ok: true })
    }

    if (req.method === 'POST') {
      // Send a test message to one channel (or all enabled channels)
      const body = await readJson<{ channel?: NotificationChannel; message?: NotifyMessage }>(req)
      const settings = await getNotificationSettings(env)

      const message: NotifyMessage = body.message ?? {
        title: '🔔 UptimeFlare 测试通知',
        body: '如果你收到这条消息，说明该通知渠道配置正确。',
        short: '测试通知',
        tags: ['uptime', 'test'],
      }

      const targets = body.channel ? [body.channel] : settings.channels.filter((c) => c.enabled)
      if (targets.length === 0) {
        return json({ error: '没有可发送的渠道' }, { status: 400 })
      }

      const results = []
      for (const channel of targets) {
        results.push(await sendToChannel(channel, message))
      }
      await writeAudit(env, {
        username: auth.user.username,
        action: 'test_notification',
        detail: results.map((r) => ({ channel: r.channel, ok: r.ok, error: r.error })),
        ip,
      })
      return json({ results })
    }

    return json({ error: 'Method not allowed' }, { status: 405 })
  } catch (err) {
    return handleApiError(err)
  }
}
