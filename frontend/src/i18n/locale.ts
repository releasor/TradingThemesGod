import { useCallback } from 'react'
import { create } from 'zustand'

import { messages, type MessageKey } from '@/i18n/messages'

export type { MessageKey }

export const APP_LOCALES = ['zh', 'zh-Hant', 'en', 'ja', 'ko'] as const
export type AppLocale = (typeof APP_LOCALES)[number]
export type LocalePreference = 'system' | AppLocale

const STORAGE_KEY = 'locale'

const HTML_LANG: Record<AppLocale, string> = {
  zh: 'zh-CN',
  'zh-Hant': 'zh-Hant',
  en: 'en',
  ja: 'ja',
  ko: 'ko',
}

const INTL_LOCALE: Record<AppLocale, string> = {
  zh: 'zh-CN',
  'zh-Hant': 'zh-Hant',
  en: 'en',
  ja: 'ja',
  ko: 'ko',
}

export function matchLocaleTag(tag: string): AppLocale | null {
  const value = tag.trim().toLowerCase().replace(/_/g, '-')
  if (!value) return null
  if (value.startsWith('zh')) {
    if (value.includes('hant') || value.includes('-tw') || value.includes('-hk') || value.includes('-mo')) {
      return 'zh-Hant'
    }
    return 'zh'
  }
  if (value.startsWith('en')) return 'en'
  if (value.startsWith('ja')) return 'ja'
  if (value.startsWith('ko')) return 'ko'
  return null
}

/** 按语言列表从前往后匹配。都不支持时用简体中文。 */
export function detectDeviceLocale(languages: readonly string[]): AppLocale {
  for (const tag of languages) {
    const matched = matchLocaleTag(tag)
    if (matched) return matched
  }
  return 'zh'
}

export function readDeviceLanguages(): string[] {
  if (typeof navigator === 'undefined') return ['zh-CN']
  const list = navigator.languages?.length ? Array.from(navigator.languages) : []
  if (navigator.language) list.push(navigator.language)
  return list
}

export function isLocalePreference(value: string | null): value is LocalePreference {
  return value === 'system' || (APP_LOCALES as readonly string[]).includes(value ?? '')
}

export function readLocalePreference(): LocalePreference {
  if (typeof localStorage === 'undefined') return 'system'
  const stored = localStorage.getItem(STORAGE_KEY)
  return isLocalePreference(stored) ? stored : 'system'
}

export function resolveLocale(preference: LocalePreference, languages: readonly string[]): AppLocale {
  if (preference === 'system') return detectDeviceLocale(languages)
  return preference
}

export function intlLocale(locale: AppLocale): string {
  return INTL_LOCALE[locale]
}

export function translate(locale: AppLocale, key: MessageKey, vars?: Record<string, string | number>): string {
  const template = messages[locale][key] ?? messages.zh[key]
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ''))
}

function applyDocumentLang(locale: AppLocale) {
  if (typeof document === 'undefined') return
  document.documentElement.lang = HTML_LANG[locale]
}

interface LocaleState {
  preference: LocalePreference
  locale: AppLocale
  setPreference: (preference: LocalePreference) => void
}

function currentLocale(preference: LocalePreference): AppLocale {
  return resolveLocale(preference, readDeviceLanguages())
}

export const useLocaleStore = create<LocaleState>((set) => {
  const preference = readLocalePreference()
  const locale = currentLocale(preference)
  applyDocumentLang(locale)
  return {
    preference,
    locale,
    setPreference: (next) => {
      localStorage.setItem(STORAGE_KEY, next)
      const resolved = currentLocale(next)
      applyDocumentLang(resolved)
      set({ preference: next, locale: resolved })
    },
  }
})

export function applyPreference(preference: LocalePreference) {
  useLocaleStore.getState().setPreference(preference)
}

if (typeof window !== 'undefined') {
  window.addEventListener('languagechange', () => {
    if (useLocaleStore.getState().preference !== 'system') return
    const locale = currentLocale('system')
    applyDocumentLang(locale)
    useLocaleStore.setState({ locale })
  })
}

export function useT() {
  const locale = useLocaleStore((state) => state.locale)
  return useCallback(
    (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars),
    [locale]
  )
}
