import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { changePassword, fetchCurrentUser } from '@/api/auth'
import { SettingsSubnav } from '@/components/SettingsSubnav'
import { FieldGlideSelect } from '@/components/react-bits/GlideSelect/FieldGlideSelect'
import { useTheme } from '@/components/ThemeToggle'
import { intlLocale, useLocaleStore, useT, type AppLocale, type LocalePreference } from '@/i18n/locale'
import { btnPrimary, field, segment, segmentItem } from '@/lib/appleControls'
import { useAuthStore } from '@/stores/auth'

function apiErrorMessage(error: unknown, fallback: string): string {
  const value = error as {
    response?: { data?: { detail?: string | { msg?: string }[]; message?: string } }
    message?: string
  }
  const detail = value.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg
  return value.response?.data?.message || value.message || fallback
}

function formatCreatedAt(value: string | undefined, locale: AppLocale): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(intlLocale(locale), { hour12: false })
}

const LANGUAGE_OPTIONS: { value: LocalePreference; label: 'account.followDevice' | `lang.${'zh' | 'zhHant' | 'en' | 'ja' | 'ko'}` }[] = [
  { value: 'system', label: 'account.followDevice' },
  { value: 'zh', label: 'lang.zh' },
  { value: 'zh-Hant', label: 'lang.zhHant' },
  { value: 'en', label: 'lang.en' },
  { value: 'ja', label: 'lang.ja' },
  { value: 'ko', label: 'lang.ko' },
]

/** 账号设置页：账号信息、改密与界面偏好 */
export function AccountSettings() {
  const [searchParams] = useSearchParams()
  const fromPrompt = searchParams.get('from') === 'prompt'
  const token = useAuthStore((state) => state.token)
  const user = useAuthStore((state) => state.user)
  const setAuth = useAuthStore((state) => state.setAuth)
  const { theme, setTheme } = useTheme()
  const t = useT()
  const locale = useLocaleStore((state) => state.locale)
  const preference = useLocaleStore((state) => state.preference)
  const setPreference = useLocaleStore((state) => state.setPreference)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [passwordSuccess, setPasswordSuccess] = useState('')
  const [passwordLoading, setPasswordLoading] = useState(false)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void fetchCurrentUser()
      .then((fresh) => {
        if (cancelled) return
        setAuth(token, fresh)
      })
      .catch(() => {
        /* 保持本地缓存用户信息 */
      })
    return () => {
      cancelled = true
    }
  }, [token, setAuth])

  const accountHint = useMemo(() => {
    if (token && user?.username) return t('account.signedIn', { name: user.username })
    return t('account.signedOut')
  }, [token, user?.username, t])

  async function handleChangePassword(event: React.FormEvent) {
    event.preventDefault()
    setPasswordError('')
    setPasswordSuccess('')

    if (newPassword.length < 6) {
      setPasswordError(t('account.passwordShort'))
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(t('account.passwordMismatch'))
      return
    }
    if (currentPassword === newPassword) {
      setPasswordError(t('account.passwordSame'))
      return
    }

    setPasswordLoading(true)
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordSuccess(t('account.passwordUpdated'))
    } catch (error) {
      setPasswordError(apiErrorMessage(error, t('account.passwordFailed')))
    } finally {
      setPasswordLoading(false)
    }
  }

  const group = 'overflow-hidden rounded-[18px] bg-white dark:bg-[#1c1c1e]'
  const row = 'flex items-center justify-between gap-3 px-4 py-3 text-[15px]'

  return (
    <div className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] dark:bg-black dark:text-[#f5f5f7]">
      <main className="mx-auto w-full max-w-[1080px] space-y-8 px-4 py-10 sm:px-6">
        <header className="space-y-4">
          <div>
            <h1 className="text-[34px] font-semibold leading-none tracking-[-0.03em]">{t('account.title')}</h1>
            <p className="mt-2 text-[15px] text-[#6e6e73] dark:text-[#a1a1a6]">{t('account.subtitle')}</p>
          </div>
          <SettingsSubnav />
        </header>

        <div className="max-w-[720px] space-y-8">
        <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">{accountHint}</p>

        <section className="space-y-2" aria-labelledby="account-info-heading">
          <h2 id="account-info-heading" className="px-4 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            {t('account.info')}
          </h2>
          <div className={group}>
            {token && user ? (
              <dl>
                <div className={`${row} border-b border-black/[0.06] dark:border-white/10`}>
                  <dt className="text-[#6e6e73] dark:text-[#a1a1a6]">{t('auth.username')}</dt>
                  <dd className="font-medium">{user.username}</dd>
                </div>
                <div className={`${row} border-b border-black/[0.06] dark:border-white/10`}>
                  <dt className="text-[#6e6e73] dark:text-[#a1a1a6]">{t('account.userId')}</dt>
                  <dd className="font-medium">{user.id}</dd>
                </div>
                <div className={row}>
                  <dt className="text-[#6e6e73] dark:text-[#a1a1a6]">{t('account.createdAt')}</dt>
                  <dd className="font-medium">{formatCreatedAt(user.created_at, locale)}</dd>
                </div>
              </dl>
            ) : (
              <p className="px-4 py-3 text-[15px] text-[#6e6e73]">
                {t('account.signedOutLead')}{' '}
                <Link to="/login" className="text-[#0066cc] dark:text-[#2997ff]">
                  {t('account.goLogin')}
                </Link>
                {t('account.signedOutTail')}
              </p>
            )}
          </div>
        </section>

        <section className="space-y-2" aria-labelledby="password-heading">
          <h2 id="password-heading" className="px-4 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            {t('account.password')}
          </h2>
          <div className={`${group} p-4`}>
            {token ? (
              <form className="space-y-3" onSubmit={handleChangePassword}>
                <label className="block space-y-1.5 text-[13px]">
                  <span className="text-[#6e6e73] dark:text-[#a1a1a6]">{t('account.currentPassword')}</span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className={`${field} py-2`}
                  />
                </label>
                <label className="block space-y-1.5 text-[13px]">
                  <span className="text-[#6e6e73] dark:text-[#a1a1a6]">{t('account.newPassword')}</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className={`${field} py-2`}
                  />
                </label>
                <label className="block space-y-1.5 text-[13px]">
                  <span className="text-[#6e6e73] dark:text-[#a1a1a6]">{t('account.confirmPassword')}</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={`${field} py-2`}
                  />
                </label>
                {passwordError ? <p className="text-sm text-destructive">{passwordError}</p> : null}
                {passwordSuccess ? <p className="text-sm text-primary">{passwordSuccess}</p> : null}
                <button type="submit" disabled={passwordLoading} className={btnPrimary}>
                  {passwordLoading ? t('account.saving') : t('account.updatePassword')}
                </button>
              </form>
            ) : (
              <p className="text-[15px] text-[#6e6e73]">{t('account.passwordNeedLogin')}</p>
            )}
          </div>
        </section>

        <section className="space-y-2" aria-labelledby="theme-heading">
          <h2 id="theme-heading" className="px-4 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            {t('account.theme')}
          </h2>
          <div className={`${group} p-4`}>
            <div className={segment} role="group" aria-label={t('account.theme')}>
              {(
                [
                  { value: 'light', label: t('account.light') },
                  { value: 'dark', label: t('account.dark') },
                  { value: 'system', label: t('account.systemTheme') },
                ] as const
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={theme === option.value}
                  onClick={() => setTheme(option.value)}
                  className={segmentItem(theme === option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="space-y-2" aria-labelledby="language-heading">
          <h2 id="language-heading" className="px-4 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            {t('account.language')}
          </h2>
          <div className={`${group} space-y-3 p-4`}>
            <label className="block space-y-1.5 text-[13px]">
              <span className="sr-only">{t('account.languageLabel')}</span>
              <FieldGlideSelect
                ariaLabel={t('account.languageLabel')}
                value={preference}
                onChange={(next) => setPreference(next as LocalePreference)}
                options={LANGUAGE_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))}
              />
            </label>
            <p className="text-[13px] leading-5 text-[#6e6e73] dark:text-[#a1a1a6]">
              {t('account.languageHint')} {t('account.currentLanguage', { name: t(LANGUAGE_OPTIONS.find((option) => option.value === locale)?.label ?? 'lang.zh') })}
            </p>
          </div>
        </section>

        <section className="space-y-2" aria-labelledby="models-heading">
          <h2 id="models-heading" className="px-4 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            {t('account.models')}
          </h2>
          <p className={`${group} px-4 py-3 text-[15px] text-[#6e6e73] dark:text-[#a1a1a6]`}>
            {t('account.modelsLead')}{' '}
            <Link
              to={fromPrompt ? '/settings/models?from=prompt' : '/settings/models'}
              className="text-[#0066cc] dark:text-[#2997ff]"
            >
              {t('nav.modelSettings')}
            </Link>
            {t('account.modelsTail')}
          </p>
        </section>
        </div>
      </main>
    </div>
  )
}
