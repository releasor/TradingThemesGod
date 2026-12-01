import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { changePassword, fetchCurrentUser } from '@/api/auth'
import { SettingsSubnav } from '@/components/SettingsSubnav'
import { useTheme } from '@/components/ThemeToggle'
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

function formatCreatedAt(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', { hour12: false })
}

/** 账号设置页：账号信息、改密与界面偏好 */
export function AccountSettings() {
  const [searchParams] = useSearchParams()
  const fromPrompt = searchParams.get('from') === 'prompt'
  const token = useAuthStore((state) => state.token)
  const user = useAuthStore((state) => state.user)
  const setAuth = useAuthStore((state) => state.setAuth)
  const { theme, setTheme } = useTheme()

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
    if (token && user?.username) return `已登录：${user.username}`
    return '未登录：可前往登录页登录；登录后可保存个人模型配置'
  }, [token, user?.username])

  async function handleChangePassword(event: React.FormEvent) {
    event.preventDefault()
    setPasswordError('')
    setPasswordSuccess('')

    if (newPassword.length < 6) {
      setPasswordError('新密码至少 6 位')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('两次输入的新密码不一致')
      return
    }
    if (currentPassword === newPassword) {
      setPasswordError('新密码不能与当前密码相同')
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
      setPasswordSuccess('密码已更新')
    } catch (error) {
      setPasswordError(apiErrorMessage(error, '修改密码失败'))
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
            <h1 className="text-[34px] font-semibold leading-none tracking-[-0.03em]">账号设置</h1>
            <p className="mt-2 text-[15px] text-[#6e6e73] dark:text-[#a1a1a6]">登录状态与界面偏好</p>
          </div>
          <SettingsSubnav />
        </header>

        <div className="max-w-[720px] space-y-8">
        <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">{accountHint}</p>

        <section className="space-y-2" aria-labelledby="account-info-heading">
          <h2 id="account-info-heading" className="px-4 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            账号信息
          </h2>
          <div className={group}>
            {token && user ? (
              <dl>
                <div className={`${row} border-b border-black/[0.06] dark:border-white/10`}>
                  <dt className="text-[#6e6e73] dark:text-[#a1a1a6]">用户名</dt>
                  <dd className="font-medium">{user.username}</dd>
                </div>
                <div className={`${row} border-b border-black/[0.06] dark:border-white/10`}>
                  <dt className="text-[#6e6e73] dark:text-[#a1a1a6]">用户 ID</dt>
                  <dd className="font-medium">{user.id}</dd>
                </div>
                <div className={row}>
                  <dt className="text-[#6e6e73] dark:text-[#a1a1a6]">注册时间</dt>
                  <dd className="font-medium">{formatCreatedAt(user.created_at)}</dd>
                </div>
              </dl>
            ) : (
              <p className="px-4 py-3 text-[15px] text-[#6e6e73]">
                尚未登录。请先{' '}
                <Link to="/login" className="text-[#0066cc] dark:text-[#2997ff]">
                  前往登录
                </Link>
                。
              </p>
            )}
          </div>
        </section>

        <section className="space-y-2" aria-labelledby="password-heading">
          <h2 id="password-heading" className="px-4 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            修改密码
          </h2>
          <div className={`${group} p-4`}>
            {token ? (
              <form className="space-y-3" onSubmit={handleChangePassword}>
                <label className="block space-y-1.5 text-[13px]">
                  <span className="text-[#6e6e73] dark:text-[#a1a1a6]">当前密码</span>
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
                  <span className="text-[#6e6e73] dark:text-[#a1a1a6]">新密码</span>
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
                  <span className="text-[#6e6e73] dark:text-[#a1a1a6]">确认新密码</span>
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
                  {passwordLoading ? '保存中…' : '更新密码'}
                </button>
              </form>
            ) : (
              <p className="text-[15px] text-[#6e6e73]">登录后可修改密码。</p>
            )}
          </div>
        </section>

        <section className="space-y-2" aria-labelledby="theme-heading">
          <h2 id="theme-heading" className="px-4 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            界面主题
          </h2>
          <div className={`${group} p-4`}>
            <div className={segment} role="group" aria-label="界面主题">
              {(
                [
                  { value: 'light', label: '亮色' },
                  { value: 'dark', label: '暗色' },
                  { value: 'system', label: '跟随系统' },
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

        <section className="space-y-2" aria-labelledby="models-heading">
          <h2 id="models-heading" className="px-4 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            模型与本地数据
          </h2>
          <p className={`${group} px-4 py-3 text-[15px] text-[#6e6e73] dark:text-[#a1a1a6]`}>
            AI 模型、API Key 与默认配置请到{' '}
            <Link
              to={fromPrompt ? '/settings/models?from=prompt' : '/settings/models'}
              className="text-[#0066cc] dark:text-[#2997ff]"
            >
              模型设置
            </Link>
            。
          </p>
        </section>
        </div>
      </main>
    </div>
  )
}
