import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Settings } from 'lucide-react'

import { fetchModelProviders } from '@/api/model-provider'
import { AuthNav } from '@/components/AuthNav'
import { useAuthStore } from '@/stores/auth'
import { IcpBeian } from '@/components/IcpBeian'
import { ThemeToggle } from '@/components/ThemeToggle'
import { cn } from '@/lib/utils'
import { usePromptModelSelection } from '@/features/prompt-workbench/stores/modelSelection'

const TABS = [
  { to: '/prompt/optimize', label: '优化' },
  { to: '/prompt/design', label: '设计' },
  { to: '/prompt/library', label: '我的 Prompt' },
  { to: '/prompt/chat', label: '自由聊天' },
] as const

export function PromptWorkbenchShell() {
  const { pathname } = useLocation()
  const token = useAuthStore((s) => s.token)
  const providerId = usePromptModelSelection((s) => s.providerId)
  const setProviderId = usePromptModelSelection((s) => s.setProviderId)

  const { data: providers = [] } = useQuery({
    queryKey: ['model-providers'],
    queryFn: fetchModelProviders,
    enabled: Boolean(token),
  })

  const enabled = providers.filter((p) => p.enabled)

  useEffect(() => {
    if (providerId != null) return
    const preferred = enabled.find((p) => p.is_default) ?? enabled[0]
    if (preferred) setProviderId(preferred.id)
  }, [enabled, providerId, setProviderId])

  useEffect(() => {
    const previous = document.title
    document.title = 'Prompt 工作台'
    return () => {
      document.title = previous
    }
  }, [])

  return (
    <div
      className="flex h-dvh w-full flex-col overflow-hidden bg-background"
      data-testid="prompt-workbench-shell"
    >
      <header className="apple-bar apple-bar-in z-20 shrink-0 border-b border-black/10 dark:border-white/10">
        <div className="flex h-12 w-full items-center gap-5 px-4 lg:px-8">
          <Link to="/prompt/optimize" className="shrink-0 text-[17px] font-semibold tracking-[-0.022em] text-foreground">
            Prompt
          </Link>

          <nav
            className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
            aria-label="Prompt 工作台模块"
          >
            {TABS.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  cn(
                    'apple-press shrink-0 rounded-full px-3 py-1 text-[12px] tracking-tight transition-colors duration-200',
                    isActive
                      ? 'bg-black/[0.06] font-semibold text-foreground dark:bg-white/10'
                      : 'text-[#6e6e73] hover:text-foreground dark:text-[#a1a1a6]'
                  )
                }
              >
                {tab.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <select
              aria-label="选择模型"
              className="h-8 max-w-[9rem] rounded-full border border-black/10 bg-white/70 px-3 text-[12px] outline-none transition focus:border-[#0071e3] focus:ring-4 focus:ring-[#0071e3]/15 sm:max-w-[14rem] dark:border-white/15 dark:bg-white/10"
              value={providerId ?? ''}
              onChange={(e) =>
                setProviderId(e.target.value ? Number(e.target.value) : null)
              }
            >
              {enabled.length === 0 ? (
                <option value="">未配置模型</option>
              ) : (
                enabled.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.model})
                  </option>
                ))
              )}
            </select>
            <Link
              to="/settings/models?from=prompt"
              aria-label="模型设置"
              className="apple-press inline-flex h-8 items-center gap-1 rounded-full px-3 text-[12px] text-[#0066cc] hover:underline dark:text-[#2997ff]"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden sm:inline">模型设置</span>
            </Link>
            <ThemeToggle />
            <AuthNav accountTo="/settings/account?from=prompt" />
          </div>
        </div>
      </header>

      <main key={pathname} className="apple-rise min-h-0 flex-1 overflow-hidden px-3 pb-2 pt-3 sm:px-5 lg:px-8">
        <Outlet />
      </main>
      <IcpBeian />
    </div>
  )
}
