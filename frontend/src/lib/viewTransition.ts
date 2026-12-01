import { flushSync } from 'react-dom'

export type ViewTransitionDirection = 'fade' | 'forward' | 'back' | 'tab'

/** Run a route update inside the View Transitions API when the browser supports it. */
export function withViewTransition(update: () => void, direction: ViewTransitionDirection = 'fade') {
  const root = document.documentElement
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const doc = document as Document & {
    startViewTransition?: (callback: () => void) => { finished: Promise<void> }
  }
  const start = doc.startViewTransition?.bind(doc)

  if (reduced || typeof start !== 'function') {
    update()
    return
  }

  root.dataset.vt = direction
  try {
    const transition = start(() => {
      flushSync(update)
    })
    transition.finished.finally(() => {
      if (root.dataset.vt === direction) delete root.dataset.vt
    })
  } catch {
    delete root.dataset.vt
    update()
  }
}
