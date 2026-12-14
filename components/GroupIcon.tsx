import {
  IconCloud,
  IconCode,
  IconDatabase,
  IconFolder,
  IconGlobe,
  IconLock,
  IconServer,
  IconStar,
} from '@tabler/icons-react'

const ICONS: Record<string, any> = {
  globe: IconGlobe,
  lock: IconLock,
  folder: IconFolder,
  server: IconServer,
  database: IconDatabase,
  cloud: IconCloud,
  code: IconCode,
  star: IconStar,
}

const ACCENTS: Record<string, string> = {
  globe: '#0b7285',
  lock: '#5f3dc4',
  folder: '#495057',
  server: '#1971c2',
  database: '#2f9e44',
  cloud: '#0c8599',
  code: '#e8590c',
  star: '#f08c00',
}

export function getGroupIconComponent(icon?: string | null) {
  return ICONS[icon ?? 'folder'] ?? IconFolder
}

export function getGroupAccent(icon?: string | null) {
  return ACCENTS[icon ?? 'folder'] ?? '#495057'
}
