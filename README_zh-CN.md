<div align="right">
  <a title="English" href="README.md"><img src="https://img.shields.io/badge/-English-545759?style=for-the-badge" alt="English"></a>
  <a title="简体中文" href="README_zh-CN.md"><img src="https://img.shields.io/badge/-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-A31F34?style=for-the-badge" alt="简体中文"></a>
</div>

# ✔[UptimeFlare](https://github.com/lyc8503/UptimeFlare)

一个由 Cloudflare Workers 驱动的功能丰富、Serverless 且免费的 Uptime 监控及状态页面。

## ⭐功能

- 开源，易于部署（全程无需本地工具，耗时不到 10 分钟），且完全免费
- 监控功能
  - 最多支持 50 个 1 分钟精度的检查
  - 支持指定全球 [310+ 个城市](https://www.cloudflare.com/network/) 的监控节点
  - 支持 HTTP/HTTPS/TCP 端口监控
  - 最多 90 天的 uptime 历史记录和 uptime 百分比跟踪
  - 可自定义的 HTTP(s) 请求方法、头和主体
  - 可自定义的 HTTP(s) 状态码和关键字检查
  - 内置通知渠道的宕机消息通知（Server酱 Max/³/Turbo、Telegram、Bark、企业微信、钉钉、飞书、Discord、Slack、通用 Webhook）
  - 多语言支持 (中文/英文)
- 管理后台（`/admin`）
  - 在浏览器里管理监控项、分组、事件、维护计划、页面外观和通知渠道，无需再改 `uptime.config.ts` 并重新发布
  - 基于会话的鉴权（PBKDF2-SHA256 + HttpOnly Cookie），支持多账号与 `admin` / `viewer`（只读）角色
  - 操作日志、配置导出/导入、通知渠道「发送测试」
- 状态页面
  - 所有类型监控的交互式 ping（响应时间）图表
  - 响应式 UI，自适应PC/手机屏幕，及亮色/暗色系统主题
  - 配置选项丰富的状态页面（标题、Logo、Favicon、链接、页脚、自定义 CSS、主题、显示模块），均可在后台修改
  - 可使用您自己的域名与 CNAME
  - 可选的密码认证（私人状态页面）
  - 用于获取实时状态数据的 JSON API
  - 兼容 Instatus 的 `https://<你的域名>/summary.json` 接口

## 👀演示

我自己的状态页面（在线演示）：https://uptimeflare.pages.dev/

一些截图：

![桌面，浅色主题](docs/desktop.png)

## 🛠 管理后台

原先写在 `uptime.config.ts` 里的配置现在都存进 D1 数据库，可在浏览器中通过 `https://<你的域名>/admin` 直接修改。

### 首次使用

1. 按原有方式部署（见 [部署到 Cloudflare](#-部署到-cloudflare)）。
2. 打开 `https://<你的域名>/admin/login`。此时还没有任何账号，页面会显示**初始化管理员**表单，填写用户名（≤ 64 字符）和密码（≥ 8 位）即可创建第一个管理员。
3. 一旦存在账号，初始化接口会永久关闭（返回 `403 已存在管理员账号，请直接登录`），其他人无法再抢占后台。

### 后台页面

| 路径 | 功能 |
| --- | --- |
| `/admin` | 仪表盘：整体状态、监控项统计、未解决事件、进行中的维护、最近操作日志 |
| `/admin/monitors` | 新增 / 编辑 / 删除 / 启用 / 停用监控项，设置排序权重、分配分组，设置期望状态码、请求头、请求体、关键字检查、超时、代理 |
| `/admin/incidents` | 创建与更新事件（`INVESTIGATING` → `IDENTIFIED` → `MONITORING` → `RESOLVED`）；监控项宕机自动产生的事件由 Worker 同步 |
| `/admin/maintenances` | 计划维护：选择受影响的监控项、起止时间与状态 |
| `/admin/notifications` | 增删改通知渠道、启用/停用、发送测试消息，设置时区、宽限期与跳过列表 |
| `/admin/page` | 页面标题、描述、Logo、Favicon、链接、自定义页脚、自定义 CSS、主题、显示模块，以及分组列表（名称 / 图标 / 顺序） |
| `/admin/system` | 账号与角色、修改当前账号密码、状态页访问密码、`summary.json` 是否公开、状态写入间隔、配置导出/导入、操作日志 |

### 鉴权

- 密码以 `pbkdf2$100000$<salt>$<hash>` 形式存储（PBKDF2-SHA256，10 万次迭代，每个账号独立随机盐，比较为常量时间）。
- 登录成功后生成随机令牌写入 `admin_sessions` 表，并通过 `HttpOnly`、`SameSite=Lax` 的 Cookie（`uf_session`）下发。会话有效期可配置（默认 168 小时），登录时会清理过期会话。
- 两种角色：`admin`（可读写）与 `viewer`（可浏览所有页面，所有写接口返回 `403 只读账号无权执行此操作`）。账号不能禁用或降级自己。
- 登录、登录失败、初始化管理员以及所有写操作都会写入 `audit_log` 表（用户、对象、IP、时间）。
- 状态页访问密码（HTTP Basic，格式 `用户名:密码`）与后台账号相互独立，在**账号与系统 → 访问控制**中配置。

### 后台 API

所有接口都需要有效会话，返回 JSON；ID 通过查询参数传递。

| 接口 | 方法 | 说明 |
| --- | --- | --- |
| `/api/admin/auth` | `GET`、`POST`、`DELETE` | 会话状态、`login` / `bootstrap` / 退出登录 |
| `/api/admin/overview` | `GET` | 仪表盘数据 |
| `/api/admin/monitors` | `GET`、`POST`、`PUT`、`DELETE` | 监控项增删改查 |
| `/api/admin/incidents` | `GET`、`POST`、`PUT`、`DELETE` | 事件增删改查 |
| `/api/admin/maintenances` | `GET`、`POST`、`PUT`、`DELETE` | 维护计划增删改查 |
| `/api/admin/notifications` | `GET`、`PUT`、`POST` | 渠道与通知设置，`POST` 用于发送测试 |
| `/api/admin/settings` | `GET`、`PUT` | 页面 / 分组 / 安全 / 检测设置 |
| `/api/admin/users` | `GET`、`POST`、`PUT`、`DELETE` | 账号管理（`PUT` 可改密码 / 角色 / 禁用状态） |
| `/api/admin/password` | `POST` | 修改当前账号密码 |
| `/api/admin/audit` | `GET` | 操作日志 |
| `/api/admin/backup` | `GET`、`POST` | 配置导出 / 导入 |

`GET /api/admin/backup` 默认会抹掉通知渠道中的密钥，加上 `?secrets=1` 才会包含。导入时不会覆盖安全设置，并且会跳过被抹掉的渠道，避免把已有密钥清空。

## 📊 `summary.json`

`GET https://<你的域名>/summary.json` 返回 Instatus 风格的页面状态快照，`/summary` 与 `/api/summary` 等价。

```json
{
  "page": {
    "name": "UptimeFlare Status",
    "url": "https://status.example.com",
    "status": "HASISSUES",
    "updatedAt": "2026-09-02T14:03:00.000Z"
  },
  "activeIncidents": [
    {
      "id": "12",
      "name": "博客不可用",
      "started": "2026-09-02T13:58:00.000Z",
      "status": "INVESTIGATING",
      "impact": "MAJOROUTAGE",
      "resolved": false,
      "updates": [
        {
          "id": "12",
          "message": "源站返回 HTTP 502",
          "started": "2026-09-02T13:58:00.000Z",
          "status": "INVESTIGATING"
        }
      ]
    }
  ],
  "activeMaintenances": [
    {
      "id": "3",
      "name": "数据库升级",
      "start": "2026-09-03T02:00:00.000Z",
      "end": "2026-09-03T04:00:00.000Z",
      "status": "NOTSTARTEDYET",
      "duration": "2880",
      "body": "预计会有短暂中断。",
      "monitors": ["db_monitor"],
      "updates": []
    }
  ],
  "components": [
    {
      "id": "blog_monitor",
      "name": "博客",
      "group": "Public",
      "status": "HASISSUES",
      "up": false,
      "latency": 0,
      "location": "SJC",
      "uptime": 99.62,
      "message": "HTTP 502"
    }
  ],
  "generatedAt": "2026-09-02T14:03:05.000Z"
}
```

可取的值：

| 字段 | 取值 |
| --- | --- |
| `page.status`、`components[].status` | `UP`、`HASISSUES`、`UNDERMAINTENANCE` |
| `activeIncidents[].status`、`activeIncidents[].updates[].status` | `INVESTIGATING`、`IDENTIFIED`、`MONITORING`、`RESOLVED` |
| `activeMaintenances[].status` | `NOTSTARTEDYET`、`INPROGRESS`、`COMPLETED` |

页面状态的判定规则：

1. `HASISSUES`：存在已启用且宕机、并且**不在**进行中的维护范围内的监控项，或存在状态不是 `RESOLVED` 的事件。
2. 否则为 `UNDERMAINTENANCE`：存在状态为 `INPROGRESS` 的维护计划。
3. 否则为 `UP`。

`activeMaintenances` 包含所有尚未 `COMPLETED` 的维护计划，`activeIncidents` 包含所有尚未 `RESOLVED` 的事件。维护状态按当前时间实时计算，因此计划中的维护会自动变为 `INPROGRESS`，结束后自动变为 `COMPLETED`。

`summary.json` 默认公开。关闭**账号与系统 → 访问控制 → `summary.json` 公开**后，访问它需要与状态页相同的 HTTP Basic 凭据。

## 🔔 通知渠道

在 `/admin/notifications` 中配置。每个渠道都可以单独启用/停用，并带有**发送测试**按钮。处于跳过列表中的监控项、以及被进行中的维护覆盖的监控项不会发送通知。

| 类型 | 必填配置 | 说明 |
| --- | --- | --- |
| `serverchan` | `sendKey` | Server酱 Max / ³ / Turbo，按 Key 前缀自动识别 |
| `telegram` | `botToken`、`chatId` | 可选 `apiBase`（反代地址）与 `parseMode` |
| `bark` | `deviceKey` | 可选 `serverUrl`、`group`、`level` |
| `wecom` | `webhookUrl` 或 `key` | 企业微信群机器人 |
| `dingtalk` | `webhookUrl` 或 `accessToken` | 可选 `secret`，会自动进行 HMAC-SHA256 加签 |
| `feishu` | `webhookUrl` 或 `token` | 飞书自定义机器人 |
| `discord` | `webhookUrl` | Discord 频道 Webhook |
| `slack` | `webhookUrl` | Slack Incoming Webhook |
| `webhook` | `url` | 通用 Webhook：`method`、`headers`、`payloadType`（`json` / `param` / `x-www-form-urlencoded`）、`payload`（其中的 `$MSG` 占位符会被替换为消息内容）、`timeout` |

### Server酱 Max

默认就是 Max，填入 SendKey 保存即可。

- 接口：`POST https://<uid>.max.ft07.com/v1/send`
- 鉴权：`Authorization: Bearer scx-<uid>-<key>`
- 请求体（JSON）：`title`（≤ 100 字符）、`desp`（≤ 32 KB，支持 GitHub 风格 Markdown），可选 `short`（≤ 200 字符）与 `tags`（≤ 10 个）

同一渠道类型也兼容旧版本，按 Key 前缀自动选择接口：

| SendKey 格式 | 接口 |
| --- | --- |
| `scx-<uid>-<key>` | `https://<uid>.max.ft07.com/v1/send`（Bearer 鉴权，JSON 请求体）—— **Max** |
| `sctp<uid>t<key>` | `https://<uid>.push.ft07.com/send/<key>.send`（表单请求体）—— Server酱 ³ |
| `SCT<key>` | `https://sctapi.ftqq.com/<key>.send`（表单请求体）—— Server酱 Turbo |

无法识别的 Key 会直接报错；测试按钮会显示原始 HTTP 状态码与响应内容，便于排查配置错误。

## 🚀 部署到 Cloudflare

部署方式不变：仍然是 Cloudflare Pages 应用（`@cloudflare/next-on-pages`）加一个负责定时检测的 Worker，两者绑定同一个 D1 数据库。

- `wrangler.toml`（Pages）与 `worker/wrangler.toml` 都绑定了 `UPTIMEFLARE_D1`。请在两个文件中填写 `database_id`，或继续使用 `deploy/init_d1.py` / `deploy.tf`。
- `init.sql` 现在还会创建 `monitors`、`settings`、`incidents`、`maintenances`、`admin_users`、`admin_sessions`、`audit_log` 表。`deploy/init_d1.py` 会把 SQL 拆成单条语句逐条执行。
- **并非必须手动迁移**：运行时也会由 `ensureSchema()` 幂等地建表（按 isolate 缓存），因此已有的 D1 数据库在第一次请求时就会自动补齐新表。
- 首次运行时 `ensureSeeded()` 会把现有 `uptime.config.ts`（监控项、分组、页面设置、通知设置、维护计划）导入数据库并写入 `seeded` 标记，此后以数据库为准。
- 导入完成后，再修改 `uptime.config.ts` 不会影响监控项，请使用 `/admin`。配置文件仍用于 `callbacks`（自定义检测回调），这部分保持代码定义。
- 原有的 `uptimeflare` 状态表（检测历史）保持不变，历史数据与从 KV 升级的路径都不受影响。

本地开发方式不变：`npm run dev` 运行 Next.js 应用，`npm run preview` 模拟 Cloudflare Pages 环境。

## ⚡快速入门 / 📄文档

请参阅 [Wiki](https://github.com/lyc8503/UptimeFlare/wiki)
