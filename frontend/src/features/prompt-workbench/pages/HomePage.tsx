import type { MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

import { withViewTransition } from '@/lib/viewTransition'

const ENTRIES = [
  { to: '/prompt/optimize', title: '优化', detail: '把已有 Prompt 说清楚' },
  { to: '/prompt/design', title: '设计', detail: '按目标写出可复用 Prompt' },
  { to: '/prompt/library', title: '我的 Prompt', detail: '保存和继续编辑' },
  { to: '/prompt/chat', title: '自由聊天', detail: '直接和模型对话' },
] as const

function isPlainClick(event: MouseEvent) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey
}

export function HomePage() {
  const navigate = useNavigate()

  return (
    <div className="h-full overflow-y-auto bg-white px-6 py-12 dark:bg-[#1c1c1e]" data-testid="prompt-home">
      <div className="mx-auto w-full max-w-[640px]">
        <p className="text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">Prompt</p>
        <h1 className="mt-2 text-[40px] font-semibold leading-none tracking-[-0.03em] text-[#1d1d1f] dark:text-white">
          更好的 Prompt
        </h1>
        <p className="mt-4 text-[17px] leading-snug text-[#6e6e73] dark:text-[#a1a1a6]">
          优化、设计、保存，或直接和模型聊。
        </p>
        <ul className="mt-10 overflow-hidden rounded-[18px] bg-[#f2f2f7] dark:bg-black/45">
          {ENTRIES.map((entry, index) => (
            <li key={entry.to} className={index > 0 ? 'border-t border-black/[0.06] dark:border-white/10' : undefined}>
              <Link
                to={entry.to}
                className="apple-press flex items-center gap-3 px-4 py-3.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                onClick={(event) => {
                  if (!isPlainClick(event)) return
                  event.preventDefault()
                  withViewTransition(() => navigate(entry.to), 'fade')
                }}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-medium text-[#1d1d1f] dark:text-white">{entry.title}</span>
                  <span className="mt-0.5 block text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">{entry.detail}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#86868b]" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
