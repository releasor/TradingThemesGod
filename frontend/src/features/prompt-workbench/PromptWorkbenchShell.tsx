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
      className="flex h-dvh w-full flex-col overflow-hidden bg-background md:flex-row"
      data-testid="prompt-workbench-shell"
    >
      <aside className="apple-bar z-20 flex shrink-0 flex-col border-b border-black/10 md:h-full md:w-[240px] md:border-b-0 md:border-r dark:border-white/10">
        <div className="flex items-center gap-3 px-4 py-3 md:items-stretch md:px-3">
          <Link
            to="/prompt/optimize"
            className="shrink-0 text-[17px] font-semibold tracking-[-0.022em] text-foreground md:px-2"
          >
            Prompt
          </Link>
          <nav
            className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto md:flex-col md:items-stretch md:overflow-visible"
            aria-label="Prompt 工作台模块"
          >
            {TABS.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  cn(
                    'apple-press shrink-0 rounded-lg px-3 py-1.5 text-[13px] tracking-tight transition-colors duration-200 md:py-2 md:text-[15px]',
                    isActive
                      ? 'bg-black/[0.06] font-medium text-foreground dark:bg-white/10'
                      : 'text-[#6e6e73] hover:bg-black/[0.04] hover:text-foreground dark:text-[#a1a1a6] dark:hover:bg-white/[0.06]'
                  )
                }
              >
                {tab.label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-3 pb-3 md:mt-auto md:flex-col md:items-stretch">
          <select
            aria-label="选择模型"
            className="h-8 min-w-0 flex-1 rounded-lg border border-black/10 bg-white/80 px-2 text-[12px] outline-none md:h-9 md:w-full md:flex-none md:text-[13px] dark:border-white/15 dark:bg-white/10"
            value={providerId ?? ''}
            onChange={(e) => setProviderId(e.target.value ? Number(e.target.value) : null)}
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
            className="apple-press inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] text-[#0066cc] hover:underline md:h-9 md:px-2 dark:text-[#2997ff]"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden />
            模型设置
          </Link>
          <div className="flex items-center gap-2 md:justify-between">
            <ThemeToggle />
            <AuthNav accountTo="/settings/account?from=prompt" />
          </div>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <main key={pathname} className="apple-rise min-h-0 flex-1 overflow-hidden">
          <Outlet />
        </main>
        <IcpBeian />
      </div>
    </div>
  )
}
