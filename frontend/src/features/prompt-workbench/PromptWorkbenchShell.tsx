import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Settings } from 'lucide-react'

import { fetchModelProviders } from '@/api/model-provider'
import { AuthNav } from '@/components/AuthNav'
import { useAuthStore } from '@/stores/auth'
import { IcpBeian } from '@/components/IcpBeian'
import { ThemeToggle } from '@/components/ThemeToggle'
import { cn } from '@/lib/utils'
import { withViewTransition } from '@/lib/viewTransition'
import { ModelMenu } from '@/features/prompt-workbench/components/ModelMenu'
import { usePromptModelSelection } from '@/features/prompt-workbench/stores/modelSelection'

const TABS = [
  { to: '/prompt', label: '主页', end: true },
  { to: '/prompt/optimize', label: '优化', end: false },
  { to: '/prompt/design', label: '设计', end: false },
  { to: '/prompt/library', label: '我的 Prompt', end: false },
  { to: '/prompt/chat', label: '自由聊天', end: false },
] as const

function isPlainClick(event: MouseEvent) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey
}

function useSlidingTab() {
  const navRef = useRef<HTMLElement>(null)
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)

  const measure = useCallback(() => {
    const nav = navRef.current
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!nav || !active) return
    const next = {
      x: active.offsetLeft,
      y: active.offsetTop,
      w: active.offsetWidth,
      h: active.offsetHeight,
    }
    setBox((prev) =>
      prev && prev.x === next.x && prev.y === next.y && prev.w === next.w && prev.h === next.h
        ? prev
        : next
    )
  }, [])

  useLayoutEffect(() => {
    measure()
  })

  useEffect(() => {
    const nav = navRef.current
    if (!nav || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(nav)
    return () => observer.disconnect()
  }, [measure])

  return { navRef, box }
}

export function PromptWorkbenchShell() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { navRef, box } = useSlidingTab()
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
      className="flex h-dvh w-full flex-col overflow-hidden bg-[#f2f2f7] md:flex-row dark:bg-black"
      data-testid="prompt-workbench-shell"
    >
      <aside className="z-20 flex shrink-0 flex-col overflow-hidden border-b border-black/[0.06] px-3 py-3 md:h-full md:w-[232px] md:border-b-0 md:border-r md:px-3 md:py-5 dark:border-white/10">
        <Link
          to="/prompt"
          className="px-3 text-[20px] font-semibold tracking-[-0.03em] text-[#1d1d1f] dark:text-white"
        >
          Prompt
        </Link>
        <p className="mb-1 mt-6 hidden px-3 text-[11px] font-medium uppercase tracking-[0.04em] text-[#86868b] md:block">
          工作台
        </p>
        <nav
          ref={navRef}
          className="relative flex min-w-0 items-center gap-1 overflow-x-auto md:flex-col md:items-stretch md:gap-0.5 md:overflow-visible"
          aria-label="Prompt 工作台模块"
        >
          {box ? (
            <span
              aria-hidden
              className="apple-tab-indicator"
              style={{
                width: box.w,
                height: box.h,
                transform: `translate3d(${box.x}px, ${box.y}px, 0)`,
              }}
            />
          ) : null}
          {TABS.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) =>
                cn(
                  'relative z-10 shrink-0 rounded-xl px-3 py-1.5 text-left text-[13px] tracking-tight transition-colors duration-300 md:py-2 md:text-[15px]',
                  isActive
                    ? 'font-medium text-[#1d1d1f] dark:text-white'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white'
                )
              }
            >
              {tab.label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-3 flex flex-wrap items-center gap-2 md:mt-auto md:flex-col md:items-stretch md:gap-2">
          <p className="hidden px-3 text-[11px] font-medium text-[#86868b] md:block">模型</p>
          <ModelMenu
            options={enabled.map((item) => ({ id: item.id, name: item.name, model: item.model }))}
            value={providerId}
            onChange={setProviderId}
          />
          <Link
            to="/settings/models?from=prompt"
            aria-label="模型设置"
            className="apple-press inline-flex h-9 items-center gap-2 rounded-xl px-3 text-[13px] text-[#0066cc] hover:bg-black/[0.04] dark:text-[#2997ff] dark:hover:bg-white/[0.06]"
            onClick={(event) => {
              if (!isPlainClick(event)) return
              event.preventDefault()
              withViewTransition(() => navigate('/settings/models?from=prompt'), 'forward')
            }}
          >
            <Settings className="h-3.5 w-3.5" aria-hidden />
            模型设置
          </Link>
          <div className="flex items-center justify-between gap-2 px-1 pt-1">
            <ThemeToggle />
            <AuthNav compact accountTo="/settings/account?from=prompt" />
          </div>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col p-2 md:p-3 md:pl-0">
        <main className="min-h-0 flex-1 overflow-hidden rounded-[22px] border border-black/[0.06] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_rgba(0,0,0,0.06)] dark:border-white/10 dark:bg-[#1c1c1e] dark:shadow-none">
          <div key={pathname} className="apple-tab-in h-full min-h-0 overflow-hidden">
            <Outlet />
          </div>
        </main>
        <IcpBeian />
      </div>
    </div>
  )
}
