// This is a simplified example config file for quickstart
// Some not frequently used features are omitted/commented out here
// For a full-featured example, please refer to `uptime.config.full.ts`

// Don't edit this line
import { MaintenanceConfig, PageConfig, WorkerConfig } from './types/config'

const pageConfig: PageConfig = {
  // Title for your status page
  title: "hn13's Status Page",
  // Links shown at the header of your status page, could set `highlight` to `true`
  links: [
    { link: 'https://github.com', label: 'GitHub' },
    { link: 'mailto:jlh83304@gmail.com', label: 'Email Me', highlight: true },
  ],
  // Group monitors by visibility on the status page.
  // - Monitors with a clickable `statusPageLink` → `Public`
  // - Monitors without one (not clickable to jump) → `Private`
  group: {
    '🌐 Public': [
      'makerstudio_monitor',
      'hweather_monitor',
      'hncloud_monitor',
      'komari_monitor',
      'campustao_monitor',
      'blog_monitor',
    ],
    '🔒 Private': ['img_monitor', 'status_monitor', 'ai_api_monitor'],
  },
}

const workerConfig: WorkerConfig = {
  // Define all your monitors here
  monitors: [
    // IMG Service
    {
      id: 'img_monitor',
      name: 'IMG',
      method: 'GET',
      target: 'https://img.hn3.top',
      expectedCodes: [200],
      timeout: 10000,
    },
    // Status Service
    {
      id: 'status_monitor',
      name: 'Status',
      method: 'GET',
      target: 'https://status.hn3.top',
      expectedCodes: [200],
      timeout: 10000,
    },
    // MakerStudio Service
    {
      id: 'makerstudio_monitor',
      name: 'MakerStudio',
      method: 'GET',
      target: 'https://hn3.top',
      statusPageLink: 'https://hn3.top',
      expectedCodes: [200],
      timeout: 10000,
    },
    // HWeather Service
    {
      id: 'hweather_monitor',
      name: 'HWeather',
      method: 'GET',
      target: 'https://weather.hn3.top',
      statusPageLink: 'https://weather.hn3.top',
      expectedCodes: [200],
      timeout: 10000,
    },
    // HNCloud Drive Service
    {
      id: 'hncloud_monitor',
      name: 'HNCloud Drive',
      method: 'GET',
      target: 'https://hn13.qzz.io',
      statusPageLink: 'https://hn13.qzz.io',
      expectedCodes: [200],
      timeout: 10000,
    },
    // Komari Service
    {
      id: 'komari_monitor',
      name: 'Komari',
      method: 'GET',
      target: 'https://jk.hn3.top',
      statusPageLink: 'https://jk.hn3.top',
      expectedCodes: [200],
      timeout: 10000,
    },
    // CampusTao Service
    {
      id: 'campustao_monitor',
      name: 'CampusTao',
      method: 'GET',
      target: 'https://book.hn3.top',
      statusPageLink: 'https://book.hn3.top',
      expectedCodes: [200],
      timeout: 10000,
    },
    // Blog Service
    {
      id: 'blog_monitor',
      name: 'Blog',
      method: 'GET',
      target: 'https://me.hn3.top',
      statusPageLink: 'https://me.hn3.top',
      expectedCodes: [200],
      timeout: 10000,
    },
        // AI Service
    {
      id: 'ai_api_monitor',
      name: 'AI',
      method: 'GET',
      target: 'https://chat.api.hn3.top',
      expectedCodes: [200],
      timeout: 10000,
    },
  ],
  // [Optional] Notification settings
  notification: {
    // [Optional] Notification webhook settings, if not specified, no notification will be sent
    // More info at Wiki: https://github.com/lyc8503/UptimeFlare/wiki/Setup-notification
    webhook: {
      // [Required] webhook URL (example: Telegram Bot API)
      url: 'https://api.telegram.org/bot123456:ABCDEF/sendMessage',
      // [Optional] HTTP method, default to 'GET' for payloadType=param, 'POST' otherwise
      // method: 'POST',
      // [Optional] headers to be sent
      // headers: {
      //   foo: 'bar',
      // },
      // [Required] Specify how to encode the payload
      // Should be one of 'param', 'json' or 'x-www-form-urlencoded'
      // 'param': append url-encoded payload to URL search parameters
      // 'json': POST json payload as body, set content-type header to 'application/json'
      // 'x-www-form-urlencoded': POST url-encoded payload as body, set content-type header to 'x-www-form-urlencoded'
      payloadType: 'x-www-form-urlencoded',
      // [Required] payload to be sent
      // $MSG will be replaced with the human-readable notification message
      payload: {
        chat_id: 12345678,
        text: '$MSG',
      },
      // [Optional] timeout calling this webhook, in millisecond, default to 5000
      timeout: 10000,
    },
    // [Optional] timezone used in notification messages, default to "Etc/GMT"
    timeZone: 'Asia/Shanghai',
    // [Optional] grace period in minutes before sending a notification
    // notification will be sent only if the monitor is down for N continuous checks after the initial failure
    // if not specified, notification will be sent immediately
    gracePeriod: 5,
  },
}

// You can define multiple maintenances here
// During maintenance, an alert will be shown at status page
// Also, related downtime notifications will be skipped (if any)
// Of course, you can leave it empty if you don't need this feature

const maintenances: MaintenanceConfig[] = []

// Don't edit this line
export { maintenances, pageConfig, workerConfig }
