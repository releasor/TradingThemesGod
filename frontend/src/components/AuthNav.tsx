import { Link, useNavigate } from 'react-router-dom'
import { LogIn, LogOut, UserRound } from 'lucide-react'

import { useT } from '@/i18n/locale'
import { useAuthStore } from '@/stores/auth'
import { cn } from '@/lib/utils'
import { withViewTransition } from '@/lib/viewTransition'

/** 顶栏右侧：当前账号 / 登录注册 / 退出 */
export function AuthNav({
  className = '',
  accountTo = '/settings/account',
  compact = false,
  fill = false,
}: {
  className?: string
  accountTo?: string
  compact?: boolean
  /** 在窄侧栏里拉成等宽横排按钮，避免文字被挤成竖排。 */
  fill?: boolean
}) {
  const navigate = useNavigate()
  const t = useT()
  const token = useAuthStore((state) => state.token)
  const user = useAuthStore((state) => state.user)
  const clearAuth = useAuthStore((state) => state.clearAuth)

  const item = fill
    ? 'h-9 min-w-[4.5rem] flex-1 justify-center px-3 text-[13px] shrink-0'
    : 'h-8 px-3 text-[12px]'

  if (!token) {
    return (
      <div className={cn('flex items-center gap-1.5', fill && 'w-full', className)} data-testid="auth-nav">
        <Link
          to="/login"
          className={cn(
            'apple-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium text-[#0066cc] hover:bg-black/[0.05] dark:text-[#2997ff] dark:hover:bg-white/10',
            item
          )}
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey) return
            event.preventDefault()
            withViewTransition(() => navigate('/login'), 'fade')
          }}
        >
          <LogIn className="h-3.5 w-3.5" />
          {t('auth.login')}
        </Link>
        <Link
          to="/register"
          className={cn(
            'apple-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0071e3] font-medium text-white hover:bg-[#0077ed]',
            item
          )}
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey) return
            event.preventDefault()
            withViewTransition(() => navigate('/register'), 'fade')
          }}
        >
          {t('auth.register')}
        </Link>
      </div>
    )
  }

  return (
      <div className={cn('flex items-center gap-1.5', fill && 'w-full', className)} data-testid="auth-nav">
      <Link
        to={accountTo}
        className="apple-press inline-flex h-8 max-w-[9rem] items-center gap-1.5 truncate rounded-full px-3 text-[12px] text-foreground hover:bg-black/[0.05] dark:hover:bg-white/10"
        onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey) return
          event.preventDefault()
          withViewTransition(() => navigate(accountTo), 'forward')
        }}
        title={user?.username ? t('auth.accountTitle', { name: user.username }) : t('account.title')}
        aria-label={t('auth.openAccount')}
      >
        <UserRound className="h-3.5 w-3.5 shrink-0" />
        {compact ? null : (
          <span className="hidden truncate text-foreground sm:inline">{user?.username}</span>
        )}
      </Link>
      <button
        type="button"
        onClick={() => {
          clearAuth()
          navigate('/login')
        }}
        className="apple-press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium text-[#6e6e73] hover:text-foreground"
        aria-label={t('auth.logoutLabel')}
      >
        <LogOut className="h-3.5 w-3.5" />
        {compact ? null : <span className="hidden sm:inline">{t('auth.logout')}</span>}
      </button>
    </div>
  )
}
