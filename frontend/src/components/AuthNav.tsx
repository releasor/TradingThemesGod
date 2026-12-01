import { Link, useNavigate } from 'react-router-dom'
import { LogIn, LogOut, UserRound } from 'lucide-react'

import { useAuthStore } from '@/stores/auth'
import { cn } from '@/lib/utils'
import { withViewTransition } from '@/lib/viewTransition'

/** 顶栏右侧：当前账号 / 登录注册 / 退出 */
export function AuthNav({
  className = '',
  accountTo = '/settings/account',
  compact = false,
}: {
  className?: string
  accountTo?: string
  compact?: boolean
}) {
  const navigate = useNavigate()
  const token = useAuthStore((state) => state.token)
  const user = useAuthStore((state) => state.user)
  const clearAuth = useAuthStore((state) => state.clearAuth)

  if (!token) {
    return (
      <div className={cn('flex items-center gap-1.5', className)} data-testid="auth-nav">
        <Link
          to="/login"
          className="apple-press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey) return
            event.preventDefault()
            withViewTransition(() => navigate('/login'), 'fade')
          }}
        >
          <LogIn className="h-3.5 w-3.5" />
          登录
        </Link>
        <Link
          to="/register"
          className="apple-press inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0071e3] px-3 text-[12px] font-medium text-white hover:bg-[#0077ed]"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey) return
            event.preventDefault()
            withViewTransition(() => navigate('/register'), 'fade')
          }}
        >
          注册
        </Link>
      </div>
    )
  }

  return (
    <div className={cn('flex items-center gap-1.5', className)} data-testid="auth-nav">
      <Link
        to={accountTo}
        className="apple-press inline-flex h-8 max-w-[9rem] items-center gap-1.5 truncate rounded-full px-3 text-[12px] text-foreground hover:bg-black/[0.05] dark:hover:bg-white/10"
        onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey) return
          event.preventDefault()
          withViewTransition(() => navigate(accountTo), 'forward')
        }}
        title={user?.username ? `${user.username} · 账号设置` : '账号设置'}
        aria-label="打开账号设置"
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
        aria-label="退出登录"
      >
        <LogOut className="h-3.5 w-3.5" />
        {compact ? null : <span className="hidden sm:inline">退出</span>}
      </button>
    </div>
  )
}
