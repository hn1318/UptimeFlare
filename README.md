<div align="right">
  <a title="English" href="README.md"><img src="https://img.shields.io/badge/-English-A31F34?style=for-the-badge" alt="English" /></a>
  <a title="简体中文" href="README_zh-CN.md"><img src="https://img.shields.io/badge/-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-545759?style=for-the-badge" alt="简体中文"></a>
</div>

# ✔[UptimeFlare](https://github.com/lyc8503/UptimeFlare)

A more advanced, serverless, and free uptime monitoring & status page solution, powered by Cloudflare Workers, complete with a user-friendly interface.

🎉 **[UPDATE 2026/01/03]** I have just migrated UptimeFlare from KV to D1 Database. I also updated the Terraform Cloudflare provider to v5 and improved the deployment process. The data structure has been optimized to resolve long-standing performance issues.

New users can deploy directly, while existing users can have a simple auto migration process (upgrade docs below)! Feel free to open an issue if you run into any trouble deploying.

## ⭐Features

- Open-source, easy to deploy (in under 10 minutes, no local tools required), and free
- Monitoring capabilities
  - Up to 50 checks at 1-minute intervals
  - Geo-specific checks from over [310 cities](https://www.cloudflare.com/network/) worldwide
  - Support for HTTP/HTTPS/TCP port monitoring
  - Up to 90-day uptime history and uptime percentage tracking
  - Customizable request methods, headers, and body for HTTP(s)
  - Custom status code & keyword checks for HTTP(s)
  - Downtime notification with built-in channels (Server酱 Max/³/Turbo, Telegram, Bark, WeCom, DingTalk, Feishu, Discord, Slack, generic Webhook)
  - Multi-language support (English/Chinese)
- Admin backend (`/admin`)
  - Manage monitors, groups, incidents, maintenances, page appearance and notification channels from the browser — no more editing `uptime.config.ts` and redeploying
  - Session-based authentication (PBKDF2-SHA256 + HttpOnly cookie), multiple accounts with `admin` / `viewer` (read-only) roles
  - Audit log, configuration export/import, per-channel "send test" button
- Status page
  - Interactive ping (response time) chart for all types of monitors
  - Scheduled maintenances alerts & Incident history page
  - Responsive UI that adapts to your system theme
  - Customizable status page (title, logo, favicon, links, footer, custom CSS, theme, visible sections) — all editable in the admin UI
  - Use your own domain with CNAME
  - Optional password authentication (private status page)
  - JSON API for fetching realtime status data
  - Instatus-compatible `https://<your-domain>/summary.json` endpoint
  - In-place live updates (no full page reload), friendly error/timeout pages and custom 500 page

## 👀Demo

My status page (Online demo): https://uptimeflare.pages.dev/

Some screenshots:

![Desktop, Light theme](docs/desktop.png)

## 🛠 Admin backend

Everything that used to live in `uptime.config.ts` is now stored in D1 and editable from the browser at `https://<your-domain>/admin`.

### First-time setup

1. Deploy the project as usual (see [Deploying on Cloudflare](#-deploying-on-cloudflare)).
2. Open `https://<your-domain>/admin/login`. Because no account exists yet, the page shows a **bootstrap** form — create the first administrator (username ≤ 64 chars, password ≥ 8 chars).
3. The bootstrap action is permanently disabled once an account exists (`403 已存在管理员账号，请直接登录`), so nobody can claim the backend afterwards.

### Pages

| Path | What you can do |
| --- | --- |
| `/admin` | Dashboard: overall status, monitor counts, open incidents, active maintenances, recent audit entries |
| `/admin/monitors` | Create / edit / delete / enable / disable monitors, set sort weight, assign a group, set expected status codes, headers, body, keyword checks, timeout, proxy |
| `/admin/incidents` | Create and update incidents (`INVESTIGATING` → `IDENTIFIED` → `MONITORING` → `RESOLVED`); auto-generated incidents from down monitors are synced by the Worker |
| `/admin/maintenances` | Schedule maintenances, pick affected monitors, set start/end time and status |
| `/admin/notifications` | Add/edit channels, toggle them, send a test message, set time zone, grace period and skip list |
| `/admin/page` | Page title, description, logo, favicon, links, custom footer, custom CSS, theme, which sections to show, plus the group list (name / icon / order) |
| `/admin/system` | Accounts and roles, change your own password, status-page password, `summary.json` visibility, state write interval, configuration export/import, audit log |

### Authentication

- Passwords are stored as `pbkdf2$100000$<salt>$<hash>` (PBKDF2-SHA256, 100 000 iterations, random per-user salt, constant-time comparison).
- Login issues a random token stored in the `admin_sessions` table and returned as an `HttpOnly`, `SameSite=Lax` cookie (`uf_session`). Session lifetime is configurable (default 168 h); expired sessions are cleaned up on login.
- Two roles: `admin` (full read/write) and `viewer` (can browse every page, all write APIs answer `403 只读账号无权执行此操作`). An account cannot disable or downgrade itself.
- Every login, failed login, bootstrap and write operation is written to the `audit_log` table with user, target, IP and timestamp.
- The status-page password (HTTP Basic, `user:password`) is independent from admin accounts and is configured under **账号与系统 → 访问控制**.

### Admin API

All endpoints require a valid session and return JSON. IDs are passed as query parameters.

| Endpoint | Methods | Purpose |
| --- | --- | --- |
| `/api/admin/auth` | `GET`, `POST`, `DELETE` | Session state, `login` / `bootstrap` / `logout` |
| `/api/admin/overview` | `GET` | Dashboard data |
| `/api/admin/monitors` | `GET`, `POST`, `PUT`, `DELETE` | Monitor CRUD |
| `/api/admin/incidents` | `GET`, `POST`, `PUT`, `DELETE` | Incident CRUD |
| `/api/admin/maintenances` | `GET`, `POST`, `PUT`, `DELETE` | Maintenance CRUD |
| `/api/admin/notifications` | `GET`, `PUT`, `POST` | Channels, settings, `test` |
| `/api/admin/settings` | `GET`, `PUT` | Page / group / security / worker settings |
| `/api/admin/users` | `GET`, `POST`, `PUT`, `DELETE` | Account management (`PUT` changes password / role / disabled) |
| `/api/admin/password` | `POST` | Change own password |
| `/api/admin/audit` | `GET` | Audit log |
| `/api/admin/backup` | `GET`, `POST` | Export / import configuration |

`GET /api/admin/backup` redacts channel credentials by default; append `?secrets=1` to include them. Import never touches security settings, and redacted channels are skipped so existing credentials are not wiped.

## 📊 `summary.json`

`GET https://<your-domain>/summary.json` returns an Instatus-style snapshot of the page. `/summary` and `/api/summary` are equivalent.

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
      "name": "Blog is down",
      "started": "2026-09-02T13:58:00.000Z",
      "status": "INVESTIGATING",
      "impact": "MAJOROUTAGE",
      "resolved": false,
      "updates": [
        {
          "id": "12",
          "message": "HTTP 502 from origin",
          "started": "2026-09-02T13:58:00.000Z",
          "status": "INVESTIGATING"
        }
      ]
    }
  ],
  "activeMaintenances": [
    {
      "id": "3",
      "name": "Database upgrade",
      "start": "2026-09-03T02:00:00.000Z",
      "end": "2026-09-03T04:00:00.000Z",
      "status": "NOTSTARTEDYET",
      "duration": "2880",
      "body": "Short downtime expected.",
      "monitors": ["db_monitor"],
      "updates": []
    }
  ],
  "components": [
    {
      "id": "blog_monitor",
      "name": "Blog",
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

Supported values:

| Field | Values |
| --- | --- |
| `page.status`, `components[].status` | `UP`, `HASISSUES`, `UNDERMAINTENANCE` |
| `activeIncidents[].status`, `activeIncidents[].updates[].status` | `INVESTIGATING`, `IDENTIFIED`, `MONITORING`, `RESOLVED` |
| `activeMaintenances[].status` | `NOTSTARTEDYET`, `INPROGRESS`, `COMPLETED` |

How the page status is derived:

1. `HASISSUES` — at least one enabled monitor is down **and not** covered by an in-progress maintenance, or at least one incident is not `RESOLVED`.
2. Otherwise `UNDERMAINTENANCE` — at least one maintenance is `INPROGRESS`.
3. Otherwise `UP`.

`activeMaintenances` contains everything that is not `COMPLETED` yet, and `activeIncidents` contains every incident that is not `RESOLVED`. Maintenance status is computed from the current time, so a scheduled window turns `INPROGRESS` and then `COMPLETED` on its own.

By default `summary.json` is public. Turn off **账号与系统 → 访问控制 → `summary.json` 公开** to require the same HTTP Basic credentials as the status page.

## ⚡ Live data refresh & error handling

The home page no longer reloads itself. After the initial server render it polls the site every 30 seconds (paused while the tab is hidden, refreshed immediately when it becomes visible again):

- `GET /api/status?fp=<fingerprint>` — returns `{ "changed": false }` when nothing changed, or the full snapshot (`stateStr`, `monitors`, `maintenances`, `maintenanceMonitorIds`, `monitorNames`, `page`, `groups`, `fingerprint`) when it did. The page then re-renders the affected components in place, so scroll position and expanded groups are preserved.
- The fingerprint covers the monitor state blob, monitors, maintenances, page settings and groups, so admin edits show up on the next poll too.
- The endpoint honours the status-page password (HTTP Basic) and is served with `Cache-Control: no-store`.

Server-side rendering is now defensive:

- Each page/API loads its data with a bounded number of parallel D1 queries (settings, monitors, maintenances and the state blob) and an 8-second timeout.
- If loading fails or times out, the page renders a friendly "Unable to load status data" screen with a retry button and starts polling automatically — instead of surfacing a bare `500 Internal Server Error`.
- `pages/500.tsx` replaces Next.js' default unstyled 500 page, and a React error boundary catches client render errors.
- `/api/data` returns `503` with `{ "error": "No data available yet", "code": "NO_DATA" }` while the Worker has not written any state yet.

## 🔔 Notification channels

Configure channels under `/admin/notifications`. Every channel can be enabled/disabled individually and has a **send test** button. Monitors in the skip list, and monitors covered by an in-progress maintenance, never send notifications.

| Type | Required config | Notes |
| --- | --- | --- |
| `serverchan` | `sendKey` | Server酱 Max / ³ / Turbo, auto-detected from the key prefix |
| `telegram` | `botToken`, `chatId` | Optional `apiBase` (for reverse proxies) and `parseMode` |
| `bark` | `deviceKey` | Optional `serverUrl`, `group`, `level` |
| `wecom` | `webhookUrl` or `key` | WeCom group robot |
| `dingtalk` | `webhookUrl` or `accessToken` | Optional `secret` — HMAC-SHA256 signing is applied automatically |
| `feishu` | `webhookUrl` or `token` | Feishu custom bot |
| `discord` | `webhookUrl` | Discord channel webhook |
| `slack` | `webhookUrl` | Slack incoming webhook |
| `webhook` | `url` | Generic: `method`, `headers`, `payloadType` (`json` / `param` / `x-www-form-urlencoded`), `payload` (any `$MSG` placeholder is replaced with the message), `timeout` |

### Server酱 Max

Max is the default target — just paste the SendKey and save.

- Endpoint: `POST https://<uid>.max.ft07.com/v1/send`
- Auth: `Authorization: Bearer scx-<uid>-<key>`
- Body (JSON): `title` (≤ 100 chars), `desp` (≤ 32 KB, GitHub-flavored Markdown), optional `short` (≤ 200 chars) and `tags` (≤ 10)

The key prefix decides which API is used, so the same channel type also covers the older flavours:

| SendKey format | Endpoint |
| --- | --- |
| `scx-<uid>-<key>` | `https://<uid>.max.ft07.com/v1/send` (Bearer auth, JSON body) — **Max** |
| `sctp<uid>t<key>` | `https://<uid>.push.ft07.com/send/<key>.send` (form body) — Server酱 ³ |
| `SCT<key>` | `https://sctapi.ftqq.com/<key>.send` (form body) — Server酱 Turbo |

Anything unrecognised is rejected with an explicit error, and the test button shows the raw HTTP status and response body so misconfigured keys are easy to spot.

## 🚀 Deploying on Cloudflare

Deployment is unchanged — still a Cloudflare Pages app (`@cloudflare/next-on-pages`) plus a Worker for the scheduled checks, both bound to the same D1 database:

- `wrangler.toml` (Pages) and `worker/wrangler.toml` both bind `UPTIMEFLARE_D1`. Update `database_id` in both files, or keep using `deploy/init_d1.py` / `deploy.tf`.
- `init.sql` now also creates `monitors`, `settings`, `incidents`, `maintenances`, `admin_users`, `admin_sessions` and `audit_log`. `deploy/init_d1.py` splits it into individual statements and runs them one by one.
- **No manual migration is strictly required**: the schema is also applied at runtime by `ensureSchema()` (idempotent, cached per isolate), so an existing D1 database picks up the new tables on the first request.
- On the first run, `ensureSeeded()` copies your existing `uptime.config.ts` (monitors, groups, page settings, notification settings, maintenances) into the database and sets a `seeded` flag. From then on the database is the source of truth.
- After seeding, editing `uptime.config.ts` no longer changes your monitors — use `/admin`. The config file is still read for `callbacks` (custom check callbacks), which stay code-defined.
- The legacy `uptimeflare` state table (check history) is untouched, so existing history and the upgrade path from KV keep working.

Local development is unchanged: `npm run dev` for the Next.js app, and `npm run preview` for the Cloudflare Pages emulation.

## ⚡Quickstart / 📄Documentation

Please refer to [Wiki](https://github.com/lyc8503/UptimeFlare/wiki)

## 🚀Upgrade existing deployments

Get the latest features right away with [simple upgrade process](https://github.com/lyc8503/UptimeFlare/wiki/Synchronize-updates-from-upstream)

## ⚙️Docs for developer

To contribute new features or customize your deployment furthermore, see [here](https://github.com/lyc8503/UptimeFlare/wiki/How-to-develop).

## New features (TODOs)

- [x] Specify region for monitors
- [x] TCP `opened` promise
- [x] ~~Use apprise to support various notification channels~~ (replaced by database-backed built-in channels)
- [x] ~~Telegram example~~
- [x] ~~[Bark](https://bark.day.app) example~~
- [x] ~~Email notification via Cloudflare Email Workers~~
- [x] Improve docs by providing simple examples
- [x] Notification grace period
- [ ] SSL certificate checks
- [x] ~~Self-host Dockerfile~~
- [x] Incident history
- [x] Improve `checkLocationWorkerRoute` and fix possible `proxy failed`
- [x] Groups
- [x] Remove old incidents
- [x] ~~Known issue~~: `fetch` doesn't support non-standard port (resolved after CF update)
- [x] Compatibility date update
- [x] Scheduled Maintenance
- [x] Add docs for dev
- [x] Migration to Terraform Cloudflare provider version 5.x
- [x] Cloudflare D1 database
- [x] Scheduled maintenances (via IIFE)
- [x] Simpler config example
- [x] Upcoming maintenances
- [x] Universal Webhook upgrade
- [x] i18n...? (maybe)
- [ ] ICMP via proxy?
- [x] Add default UA
- [x] Customizable footer
- [x] New header logo
- [x] Improve CPU time usage
- [x] Local deployment (docs WIP)
- [x] Admin backend with authentication (monitors managed from the UI, no redeploy needed)
- [x] Instatus-compatible `summary.json` endpoint
- [x] Database-backed notification channels (incl. Server酱 Max)
- [x] Page appearance / groups configurable from the admin UI
