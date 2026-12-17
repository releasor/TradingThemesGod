import { useEffect } from 'react'
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { ThemeToggle } from '@/components/ThemeToggle'
import { useT } from '@/i18n/locale'
import { useAuthStore } from '@/stores/auth'
import { cn } from '@/lib/utils'
import { withViewTransition } from '@/lib/viewTransition'

const WORKSPACE_SETTINGS_LINKS = [
  { to: '/settings/models', label: 'nav.modelSettings' },
  { to: '/settings/shortcuts', label: 'settings.shortcuts' },
  { to: '/settings/account', label: 'account.title' },
] as const

const PROMPT_SETTINGS_LINKS = [
  { to: '/settings/models?from=prompt', label: 'nav.modelSettings' },
  { to: '/settings/account?from=prompt', label: 'account.title' },
] as const

export function SettingsSubnav({ className = '' }: { className?: string }) {
  const t = useT()
  const [searchParams] = useSearchParams()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const fromPrompt = searchParams.get('from') === 'prompt'
  const links = fromPrompt ? PROMPT_SETTINGS_LINKS : WORKSPACE_SETTINGS_LINKS
  const backTo = '/prompt'
  const token = useAuthStore((state) => state.token)
  const user = useAuthStore((state) => state.user)
  const clearAuth = useAuthStore((state) => state.clearAuth)
  const showLogout = pathname === '/settings/account' && Boolean(token)

  useEffect(() => {
    if (!fromPrompt) return
    const previous = document.title
    document.title = t('shell.title')
    return () => {
      document.title = previous
    }
  }, [fromPrompt, t])

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3',
        className
      )}
    >
      <nav
        aria-label={t('settings.sections')}
        className="grid h-9 w-fit max-w-full grid-flow-col auto-cols-fr items-stretch gap-0.5 rounded-full bg-black/[0.06] p-0.5 dark:bg-white/10"
        data-testid="settings-subnav"
      >
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end
            onClick={(event) => {
              if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
              event.preventDefault()
              withViewTransition(() => navigate(link.to), 'tab')
            }}
            className={({ isActive }) =>
              cn(
                'relative inline-flex h-full items-center justify-center whitespace-nowrap rounded-full px-3 text-[13px] leading-none',
                isActive ? 'font-medium text-foreground' : 'font-normal text-[#6e6e73] hover:text-foreground'
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive ? (
                  <span
                    aria-hidden
                    className="absolute inset-0 rounded-full bg-white shadow-sm dark:bg-[#636366]"
                    style={{ viewTransitionName: 'settings-tab' }}
                  />
                ) : null}
                <span className="relative z-10">{t(link.label)}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-2">
        <ThemeToggle />
        {showLogout ? (
          <>
            {user?.username ? (
              <span
                className="hidden max-w-[10rem] truncate text-sm text-muted-foreground sm:inline"
                title={user.username}
                data-testid="settings-current-user"
              >
                {user.username}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => {
                clearAuth()
                navigate('/login')
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              aria-label={t('auth.logoutLabel')}
            >
              <LogOut className="h-3.5 w-3.5" />
              {t('auth.logout')}
            </button>
          </>
        ) : null}
        <Link
          to={backTo}
          className="apple-press inline-flex h-9 items-center rounded-full bg-black/[0.05] px-4 text-[13px] text-foreground hover:bg-black/[0.08] dark:bg-white/10 dark:hover:bg-white/16"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
            event.preventDefault()
            withViewTransition(() => navigate(backTo), 'back')
          }}
        >
          {t('settings.back')}
        </Link>
      </div>
    </div>
  )
}
