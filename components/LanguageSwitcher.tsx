import { Box, Button, Menu } from '@mantine/core'
import { IconCheck, IconChevronDown, IconLanguage } from '@tabler/icons-react'
import { useTranslation } from 'react-i18next'

export const LANGUAGES = [
  { code: 'zh-CN', label: '简体中文' },
  { code: 'en', label: 'English' },
  { code: 'zh-TW', label: '繁體中文' },
  { code: 'fr-FR', label: 'Français' },
  { code: 'de-DE', label: 'Deutsch' },
] as const

export type LanguageCode = (typeof LANGUAGES)[number]['code']

/** Map whatever i18next resolved (e.g. `zh`, `zh-hk`, `fr`) to one of the switchable options. */
export function normalizeLanguage(language: string | undefined): LanguageCode {
  const value = (language || '').toLowerCase().replace('_', '-')
  if (value.startsWith('zh')) {
    return /(tw|hk|mo|hant)/.test(value) ? 'zh-TW' : 'zh-CN'
  }
  if (value.startsWith('fr')) return 'fr-FR'
  if (value.startsWith('de')) return 'de-DE'
  return 'en'
}

export default function LanguageSwitcher() {
  const { t, i18n } = useTranslation('common')
  const active = normalizeLanguage(i18n.resolvedLanguage || i18n.language)
  const current = LANGUAGES.find((lang) => lang.code === active) ?? LANGUAGES[0]

  const changeLanguage = (code: LanguageCode) => {
    if (code !== active) i18n.changeLanguage(code)
  }

  return (
    <Menu position="bottom-end" withinPortal shadow="md" width={168} offset={6}>
      <Menu.Target>
        <Button
          variant="subtle"
          color="gray"
          size="xs"
          px={8}
          aria-label={t('Language')}
          title={t('Language')}
          leftSection={<IconLanguage size={16} />}
        >
          <Box
            component="span"
            visibleFrom="sm"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            {current.label}
            <IconChevronDown size={12} />
          </Box>
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{t('Language')}</Menu.Label>
        {LANGUAGES.map((lang) => {
          const isActive = lang.code === active
          return (
            <Menu.Item
              key={lang.code}
              onClick={() => changeLanguage(lang.code)}
              fw={isActive ? 700 : undefined}
              leftSection={
                isActive ? (
                  <IconCheck size={14} />
                ) : (
                  <span style={{ display: 'inline-block', width: 14 }} />
                )
              }
            >
              {lang.label}
            </Menu.Item>
          )
        })}
      </Menu.Dropdown>
    </Menu>
  )
}
