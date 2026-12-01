import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'

/** Mail-style inspector appears once the window can hold sidebar + text + inspector. */
export function useWideInspector() {
  const query = '(min-width: 1100px)'
  const [wide, setWide] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia(query).matches
  })

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia(query)
    const sync = () => setWide(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

  return wide
}

/** Shared controls for the workbench. Capsule buttons and quiet fields follow Apple's UI. */
export const panel =
  'flex min-h-0 flex-col rounded-[22px] border border-black/[0.06] bg-card shadow-card dark:border-white/10'

export const field =
  'w-full rounded-xl border border-transparent bg-[#f2f2f7] px-3 text-[15px] text-[#1d1d1f] outline-none transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-[#86868b] focus:border-[#0071e3] focus:bg-white focus:ring-4 focus:ring-[#0071e3]/15 dark:border-white/10 dark:bg-white/[0.06] dark:text-white dark:focus:border-[#2997ff] dark:focus:bg-white/[0.08] dark:focus:ring-[#2997ff]/20'

const btn =
  'apple-press inline-flex h-9 shrink-0 items-center justify-center rounded-full px-4 text-[13px] font-medium tracking-tight disabled:opacity-40'

export const btnPrimary = cn(btn, 'bg-primary text-primary-foreground hover:brightness-110')

export const btnGhost = cn(
  btn,
  'bg-black/[0.05] text-foreground hover:bg-black/[0.08] dark:bg-white/10 dark:hover:bg-white/[0.16]'
)
