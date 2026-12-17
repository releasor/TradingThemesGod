import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { fetchCurrentUser, register } from '@/api/auth'
import { IcpBeian } from '@/components/IcpBeian'
import Stepper, { Step } from '@/components/react-bits/Stepper/Stepper'
import { useListTheme } from '@/components/react-bits/AnimatedList/useListTheme'
import { useT } from '@/i18n/locale'
import { useAuthStore } from '@/stores/auth'

const USERNAME = /^[A-Za-z0-9_]{3,50}$/

const fieldClass =
  'w-full rounded-xl border border-black/10 bg-transparent px-3 py-2.5 text-[17px] text-foreground outline-none transition focus:border-ring focus:ring-4 focus:ring-ring/15 dark:border-white/15'

function errorMessage(error: unknown, fallback: string): string {
  const value = error as {
    response?: { data?: { detail?: string; message?: string } }
    message?: string
  }
  return value.response?.data?.detail || value.response?.data?.message || value.message || fallback
}

export function RegisterPage() {
  const navigate = useNavigate()
  const theme = useListTheme()
  const setAuth = useAuthStore((state) => state.setAuth)
  const t = useT()
  const [step, setStep] = useState(1)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const usernameOk = USERNAME.test(username)
  const passwordOk = password.length >= 6 && password.length <= 128

  async function finish() {
    if (loading || !usernameOk || !passwordOk) return
    setLoading(true)
    setError('')
    try {
      const tokenResponse = await register({ username, password })
      useAuthStore.setState({ token: tokenResponse.access_token })
      const user = await fetchCurrentUser()
      setAuth(tokenResponse.access_token, user)
      navigate('/settings/models', { replace: true })
    } catch (err) {
      setError(errorMessage(err, t('auth.registerFailed')))
      setStep(4)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="apple-rise flex min-h-screen flex-col bg-[#f5f5f7] dark:bg-black">
      <div className="mx-auto flex w-full max-w-[520px] flex-1 items-center px-4 py-10">
        <Stepper
          step={step}
          onStepChange={setStep}
          linear
          theme={theme}
          accentColor={theme === 'dark' ? '#2997ff' : '#0071e3'}
          width="100%"
          backButtonText={t('auth.back')}
          nextButtonText={t('auth.next')}
          completeButtonText={loading ? t('auth.registering') : t('auth.done')}
          nextButtonProps={{
            disabled: loading || (step === 2 && !usernameOk) || (step === 3 && !passwordOk),
            onClick: (event) => {
              if (step === 2 && !usernameOk) event.preventDefault()
              if (step === 3 && !passwordOk) event.preventDefault()
              if (step === 4) {
                event.preventDefault()
                void finish()
              }
            },
          }}
        >
          <Step title={t('auth.welcome')}>
            <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.03em]">{t('auth.welcome')}</h1>
            <p className="mt-3 text-[15px] leading-6 text-muted-foreground">{t('auth.welcomeBody')}</p>
            <p className="mt-4 text-[13px] text-muted-foreground">
              {t('auth.hasAccount')}{' '}
              <Link to="/login" className="text-primary hover:underline">
                {t('auth.goLogin')}
              </Link>
            </p>
          </Step>
          <Step title={t('auth.accountName')}>
            <label className="block space-y-2">
              <span className="text-[15px] font-medium">{t('auth.accountName')}</span>
              <input
                className={fieldClass}
                data-swarm-target=""
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                aria-label={t('auth.accountName')}
                placeholder={t('auth.accountPlaceholder')}
              />
            </label>
            <p className="mt-2 text-[13px] leading-5 text-muted-foreground">{t('auth.accountRule')}</p>
          </Step>
          <Step title={t('auth.password')}>
            <label className="block space-y-2">
              <span className="text-[15px] font-medium">{t('auth.password')}</span>
              <input
                type="password"
                className={fieldClass}
                data-swarm-target=""
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                aria-label={t('auth.password')}
                placeholder={t('auth.passwordPlaceholder')}
              />
            </label>
            <p className="mt-2 text-[13px] leading-5 text-muted-foreground">{t('auth.passwordRule')}</p>
          </Step>
          <Step title={t('auth.done')}>
            <h2 className="text-[22px] font-semibold tracking-[-0.02em]">{t('auth.ready')}</h2>
            <p className="mt-3 text-[15px] leading-6 text-muted-foreground">
              {t('auth.readyName', { name: username })}
            </p>
            <p className="mt-2 text-[13px] leading-5 text-muted-foreground">{t('auth.readyBody')}</p>
            {error ? <p className="mt-3 text-[13px] text-destructive">{error}</p> : null}
          </Step>
        </Stepper>
      </div>
      <IcpBeian />
    </div>
  )
}
