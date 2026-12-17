import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Menu, Settings, X } from 'lucide-react'

import { fetchModelProviders } from '@/api/model-provider'
import { AuthNav } from '@/components/AuthNav'
import { useAuthStore } from '@/stores/auth'
import { IcpBeian } from '@/components/IcpBeian'
import { ThemeToggle } from '@/components/ThemeToggle'
import AnimatedList, { type AnimatedListItem } from '@/components/react-bits/AnimatedList/AnimatedList'
import { useListTheme } from '@/components/react-bits/AnimatedList/useListTheme'
import { useT } from '@/i18n/locale'
import { cn } from '@/lib/utils'
import { withViewTransition } from '@/lib/viewTransition'
import { ModelMenu } from '@/modules/prompt-tools/components/ModelMenu'
import { fetchWorkContext } from '@/modules/prompt-tools/api/projects'
import { readFlowTarget, writeFlowTarget } from '@/modules/prompt-tools/flowTarget'
import { usePromptModelSelection } from '@/modules/prompt-tools/stores/modelSelection'

const TABS = [
  { to: '/prompt', label: 'nav.home', end: true },
  { to: '/prompt/optimize', label: 'nav.optimize', end: false },
  { to: '/prompt/design', label: 'nav.design', end: false },
  { to: '/prompt/video', label: 'nav.video', end: false },
  { to: '/prompt/flows', label: 'nav.flows', end: false },
  { to: '/prompt/library', label: 'nav.library', end: false },
  { to: '/prompt/chat', label: 'nav.chat', end: false },
] as const

function isPlainClick(event: MouseEvent) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey
}

function activeTabIndex(pathname: string) {
  return TABS.findIndex((tab) => (tab.end ? pathname === tab.to : pathname === tab.to || pathname.startsWith(`${tab.to}/`)))
}

export function PromptWorkbenchShell() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const listTheme = useListTheme()
  const selectedTab = activeTabIndex(pathname)
  const [menuOpen, setMenuOpen] = useState(false)
  const token = useAuthStore((s) => s.token)
  const t = useT()
  const navItems = useMemo<AnimatedListItem[]>(
    () => TABS.map((tab) => ({ id: tab.to, title: t(tab.label) })),
    [t]
  )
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
    setMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!token) return
    void fetchWorkContext()
      .then((context) => {
        if (context.flow_id && context.project_id) {
          const current = readFlowTarget()
          const sameFlow = current?.flowId === context.flow_id
          writeFlowTarget({
            projectId: context.project_id,
            projectName: context.project_name || t('shell.project'),
            flowId: context.flow_id,
            flowName: context.flow_name || t('shell.flow'),
            nodeId: sameFlow ? current?.nodeId ?? null : null,
            nodeName: sameFlow ? current?.nodeName ?? null : null,
          })
        }
      })
      .catch(() => undefined)
  }, [token, t])

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  useEffect(() => {
    const previous = document.title
    document.title = t('shell.title')
    return () => {
      document.title = previous
    }
  }, [t])

  return (
    <div
      className="flex h-dvh w-full flex-col overflow-hidden bg-transparent min-[1024px]:flex-row"
      data-testid="prompt-workbench-shell"
    >
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-black/[0.06] px-3 min-[1024px]:hidden dark:border-white/10">
        <Link
          to="/prompt"
          className="text-[20px] font-semibold tracking-[-0.03em] text-foreground"
        >
          Prompt
        </Link>
        <button
          type="button"
          className="grid h-11 w-11 place-items-center rounded-xl text-foreground hover:bg-foreground/5"
          aria-label={menuOpen ? t('nav.closeMenu') : t('nav.openMenu')}
          aria-expanded={menuOpen}
          aria-controls="prompt-nav"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>
      {menuOpen ? (
        <button
          type="button"
          className="fixed bottom-0 right-0 top-14 left-[min(100%,20rem)] z-30 bg-black/40 min-[1024px]:hidden"
          aria-label={t('nav.closeMenu')}
          onClick={() => setMenuOpen(false)}
        />
      ) : null}
      <aside
        id="prompt-nav"
        className={cn(
          'z-40 flex shrink-0 flex-col overflow-visible bg-background px-3 py-3 dark:border-border',
          'fixed inset-y-0 left-0 w-[min(100%,20rem)] border-r border-border transition-transform duration-200',
          menuOpen ? 'translate-x-0' : '-translate-x-full',
          'min-[1024px]:static min-[1024px]:z-20 min-[1024px]:h-full min-[1024px]:w-[232px] min-[1024px]:translate-x-0 min-[1024px]:border-b-0 min-[1024px]:border-r min-[1024px]:bg-transparent min-[1024px]:py-5 min-[1024px]:transition-none dark:min-[1024px]:bg-transparent'
        )}
      >
        <div className="mb-3 flex items-center justify-between min-[1024px]:mb-0">
          <Link
            to="/prompt"
            className="px-3 text-[20px] font-semibold tracking-[-0.03em] text-foreground"
          >
            Prompt
          </Link>
          <button
            type="button"
            className="grid h-11 w-11 place-items-center rounded-xl min-[1024px]:hidden"
            aria-label={t('nav.closeMenu')}
            onClick={() => setMenuOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mb-1 mt-4 hidden px-3 text-[13px] font-medium text-muted-foreground min-[1024px]:mt-6 min-[1024px]:block">
          {t('nav.workspace')}
        </p>
        <div className="min-w-0" aria-label={t('nav.promptModules')}>
          <AnimatedList
            items={navItems}
            selectedIndex={selectedTab >= 0 ? selectedTab : undefined}
            selectOnHover
            animation="pop"
            frame={false}
            appearance="bar"
            theme={listTheme}
            width="100%"
            maxHeight="none"
            gap={6}
            radius={12}
            showGradients={false}
            displayScrollbar={false}
            onItemSelect={(item) => {
              if (typeof item !== 'object' || item.id == null) return
              const to = String(item.id)
              if (to !== pathname) navigate(to)
            }}
          />
        </div>

        <div className="mt-4 flex flex-col items-stretch gap-2">
          <p className="px-3 text-[13px] font-medium text-muted-foreground">{t('nav.models')}</p>
          <ModelMenu
            options={enabled.map((item) => ({ id: item.id, name: item.name, model: item.model }))}
            value={providerId}
            onChange={setProviderId}
          />
          <Link
            to="/settings/models?from=prompt"
            aria-label={t('nav.modelSettings')}
            className="apple-press inline-flex h-11 items-center gap-2 rounded-xl px-3 text-[14px] text-primary hover:bg-foreground/5 min-[1024px]:h-9 min-[1024px]:text-[13px]"
            onClick={(event) => {
              if (!isPlainClick(event)) return
              event.preventDefault()
              withViewTransition(() => navigate('/settings/models?from=prompt'), 'forward')
            }}
          >
            <Settings className="h-3.5 w-3.5" aria-hidden />
            {t('nav.modelSettings')}
          </Link>
        </div>
        <div className="mt-auto flex flex-col items-stretch gap-2 px-1 pt-4">
          <ThemeToggle />
          <AuthNav fill compact accountTo="/settings/account?from=prompt" />
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col p-2 md:p-3 md:pl-0">
        <main className="min-h-0 flex-1 overflow-hidden bg-transparent">
          <div key={pathname} className="apple-tab-in h-full min-h-0 overflow-hidden">
            <Outlet />
          </div>
        </main>
        <IcpBeian />
      </div>
    </div>
  )
}
