/** Quiet elevated surface. Call sites still pass the older glow props; they are ignored. */

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface GlowCardProps {
  children: ReactNode
  className?: string
  contentClassName?: string
  animated?: boolean
  backgroundColor?: string
  edgeSensitivity?: number
  glowRadius?: number
  glowIntensity?: number
  fillOpacity?: number
}

export function GlowCard({ children, className, contentClassName }: GlowCardProps) {
  return (
    <section
      className={cn(
        'rounded-[22px] border border-black/[0.06] bg-card shadow-card dark:border-white/10',
        className
      )}
    >
      <div className={cn('h-full w-full', contentClassName)}>{children}</div>
    </section>
  )
}
