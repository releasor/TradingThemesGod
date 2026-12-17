import type { ReactNode } from 'react'

import GlassSurface from './GlassSurface'

/** Frosted surface for menus, alerts, and other controls that float above content. */
export function FloatingGlass({ children, radius = 16 }: { children: ReactNode; radius?: number }) {
  return (
    <GlassSurface
      className="glass-surface--sheet"
      width="100%"
      height="auto"
      borderRadius={radius}
      refraction={false}
      displace={0}
      distortionScale={0}
      mixBlendMode="normal"
      renderer="svg"
      backgroundOpacity={0.72}
      opacity={0.98}
      saturation={1.2}
    >
      {children}
    </GlassSurface>
  )
}
