import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'

import { login } from '@/api/auth'
import { fetchCurrentUser } from '@/api/auth'
import { IcpBeian } from '@/components/IcpBeian'
import { resolvePostAuthPath } from '@/modules/launch/projectEntries'
import { useT } from '@/i18n/locale'
import { useAuthStore } from '@/stores/auth'

function errorMessage(error: unknown, fallback: string): string {
  const value = error as {
    response?: { data?: { detail?: string; message?: string } }
    message?: string
  }
  return value.response?.data?.detail || value.response?.data?.message || value.message || fallback
}

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const setAuth = useAuthStore((state) => state.setAuth)
  const t = useT()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const fromQuery = searchParams.get('from')
  const from = resolvePostAuthPath(
    (location.state as { from?: string } | null)?.from ||
      (fromQuery?.startsWith('/') ? fromQuery : null)
  )

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const tokenResponse = await login({ username, password })
      useAuthStore.setState({ token: tokenResponse.access_token })
      const user = await fetchCurrentUser()
      setAuth(tokenResponse.access_token, user)
      navigate(from, { replace: true })
    } catch (err) {
      setError(errorMessage(err, t('auth.loginFailed')))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="apple-rise flex min-h-screen flex-col bg-[#f5f5f7] dark:bg-black">
      <div className="mx-auto flex w-full max-w-[420px] flex-1 items-center px-4">
      <section className="w-full rounded-[28px] bg-white px-8 py-10 shadow-[0_12px_40px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e]">
        <h1 className="text-[40px] font-semibold leading-none tracking-[-0.03em]">{t('auth.login')}</h1>
        <p className="mt-3 text-[17px] text-[#6e6e73] dark:text-[#a1a1a6]">{t('auth.loginHint')}</p>
        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <label className="block space-y-1">
            <span className="text-sm">{t('auth.username')}</span>
            <input
              className="w-full rounded-xl border border-black/10 bg-[#f5f5f7] px-3 py-2.5 text-[17px] outline-none transition focus:border-[#0071e3] focus:ring-4 focus:ring-[#0071e3]/15 dark:border-white/15 dark:bg-black"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              required
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm">{t('auth.password')}</span>
            <input
              type="password"
              className="w-full rounded-xl border border-black/10 bg-[#f5f5f7] px-3 py-2.5 text-[17px] outline-none transition focus:border-[#0071e3] focus:ring-4 focus:ring-[#0071e3]/15 dark:border-white/15 dark:bg-black"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <button
            type="submit"
            disabled={loading}
            className="apple-press mt-2 w-full rounded-full bg-[#0071e3] px-4 py-2.5 text-[17px] text-white hover:bg-[#0077ed] disabled:opacity-40"
          >
            {loading ? t('auth.loggingIn') : t('auth.login')}
          </button>
        </form>
        <p className="mt-4 text-sm text-muted-foreground">
          {t('auth.noAccount')}{' '}
          <Link to="/register" className="text-primary hover:underline">
            {t('auth.registerNow')}
          </Link>
        </p>
      </section>
      </div>
      <IcpBeian />
    </div>
  )
}
