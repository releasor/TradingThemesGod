import { cn } from '@/lib/utils'

/** Shared controls. Capsule buttons and quiet fields follow a single system. */
export const field =
  'w-full rounded-xl border border-transparent bg-[#f2f2f7] px-3 text-[15px] text-[#1d1d1f] outline-none transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-[#86868b] focus:border-[#0071e3] focus:bg-white focus:ring-4 focus:ring-[#0071e3]/15 dark:border-white/10 dark:bg-white/[0.06] dark:text-white dark:focus:border-[#2997ff] dark:focus:bg-white/[0.08] dark:focus:ring-[#2997ff]/20'

const btn =
  'apple-press inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-full px-4 text-[13px] font-medium tracking-tight disabled:opacity-40'

export const btnPrimary = cn(btn, 'bg-primary text-primary-foreground hover:brightness-110')

export const btnGhost = cn(
  btn,
  'bg-black/[0.05] text-foreground hover:bg-black/[0.08] dark:bg-white/10 dark:hover:bg-white/[0.16]'
)

export const btnDanger = cn(
  btn,
  'bg-transparent text-destructive hover:bg-destructive/10'
)

export const segment =
  'inline-flex items-center gap-0.5 rounded-full bg-black/[0.06] p-0.5 dark:bg-white/10'

export function segmentItem(active: boolean) {
  return cn(
    'apple-press rounded-full px-3 py-1 text-[13px] leading-none',
    active
      ? 'bg-white font-medium text-foreground shadow-sm dark:bg-[#636366]'
      : 'text-[#6e6e73] hover:text-foreground'
  )
}
