import { afterEach, describe, expect, it } from 'vitest'

import { applyPreference, detectDeviceLocale, matchLocaleTag, translate, useLocaleStore } from '@/i18n/locale'

describe('detectDeviceLocale', () => {
  it('matches the first supported language in the device list', () => {
    expect(detectDeviceLocale(['fr-FR', 'ja-JP', 'en-US'])).toBe('ja')
    expect(detectDeviceLocale(['zh-TW', 'en'])).toBe('zh-Hant')
    expect(detectDeviceLocale(['zh-HK'])).toBe('zh-Hant')
    expect(detectDeviceLocale(['zh-CN', 'en-US'])).toBe('zh')
    expect(detectDeviceLocale(['en-GB'])).toBe('en')
    expect(detectDeviceLocale(['ko-KR'])).toBe('ko')
  })

  it('falls back to simplified Chinese when nothing matches', () => {
    expect(detectDeviceLocale(['fr', 'de'])).toBe('zh')
    expect(detectDeviceLocale([])).toBe('zh')
  })

  it('treats script and region tags', () => {
    expect(matchLocaleTag('zh-Hant-TW')).toBe('zh-Hant')
    expect(matchLocaleTag('zh_Hans_CN')).toBe('zh')
    expect(matchLocaleTag('en_US')).toBe('en')
  })
})

describe('locale preference', () => {
  const languages = Object.getOwnPropertyDescriptor(window.navigator, 'languages')
  const language = Object.getOwnPropertyDescriptor(window.navigator, 'language')

  afterEach(() => {
    if (languages) Object.defineProperty(window.navigator, 'languages', languages)
    if (language) Object.defineProperty(window.navigator, 'language', language)
    localStorage.setItem('locale', 'zh')
    applyPreference('zh')
  })

  it('keeps an explicit choice over the device language', () => {
    applyPreference('en')
    expect(useLocaleStore.getState().locale).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(translate('en', 'account.language')).toBe('Language')
  })

  it('follows the device when the preference is system', () => {
    const languages = ['ja']
    Object.defineProperty(window.navigator, 'languages', { configurable: true, value: languages })
    Object.defineProperty(window.navigator, 'language', { configurable: true, value: 'ja' })
    applyPreference('system')
    expect(useLocaleStore.getState().preference).toBe('system')
    expect(useLocaleStore.getState().locale).toBe('ja')
    expect(document.documentElement.lang).toBe('ja')
  })
})
