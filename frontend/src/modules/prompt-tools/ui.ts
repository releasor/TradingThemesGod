import { useEffect, useState } from 'react'

export { btnDanger, btnGhost, btnPrimary, segment, segmentItem } from '@/lib/appleControls'

/** Prompt text fields stay transparent so the particle swarm can show through. */
export const field =
  'w-full rounded-xl border border-border bg-transparent px-3 text-[15px] text-foreground outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-muted-foreground focus:border-ring focus:ring-4 focus:ring-ring/15'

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

export const panel =
  'flex min-h-0 flex-col rounded-[22px] border border-black/[0.06] bg-card shadow-card dark:border-white/10'
