import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import en from '../locales/en/common.json'
import zhCN from '../locales/zh-CN/common.json'
import zhTW from '../locales/zh-TW/common.json'
import frFR from '../locales/fr-FR/common.json'
import deDE from '../locales/de-DE/common.json'

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { common: en },
      'zh-CN': { common: zhCN },
      zh: { common: zhCN },
      'zh-TW': { common: zhTW },
      fr: { common: frFR },
      'fr-FR': { common: frFR },
      de: { common: deDE },
      'de-DE': { common: deDE },
    },
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
    detection: {
      // A language picked in the UI is remembered and wins over the browser locale.
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      lookupLocalStorage: 'uptimeflare-lang',
    },
  })

if (typeof document !== 'undefined') {
  const syncHtmlLang = () => {
    document.documentElement.lang = i18n.resolvedLanguage || i18n.language || 'en'
  }
  syncHtmlLang()
  i18n.on('languageChanged', syncHtmlLang)
}

export default i18n
