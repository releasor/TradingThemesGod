import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import './DockMenu.css'

export type DockMenuItem = {
  label?: React.ReactNode
  onClick?: () => void
  icon?: React.ReactNode
  checked?: boolean
  disabled?: boolean
  shortcut?: React.ReactNode
  items?: DockMenuItem[]
  separator?: boolean
}

type Tokens = Record<string, string>
type Edge = { left: number; right: number; top: number }
type Frame = { left: number; top: number; width: number; height: number }
type SubMenu = { index: number; keyboard: boolean; edge: Edge }

type MenuCallbacks = {
  onSelect?: (row: DockMenuItem, keyboard: boolean) => void
  onDismiss?: (restore: boolean) => void
  onBack?: () => void
  onExited?: () => void
}

export type DockMenuProps = MenuCallbacks & {
  rows: DockMenuItem[]
  label?: string
  edge?: Edge
  tokens: Tokens
  leading?: React.ReactNode
  nested?: boolean
  focusFirst?: boolean
  closing?: boolean
  pressingRef: { current: boolean }
  onEnter?: () => void
}

const TAIL = 9
const MENU_RADIUS = 10
const MARGIN = 8
const POP = 'cubic-bezier(0.2, 1.25, 0.4, 1)'

const THEMES: Record<'dark' | 'light', Tokens> = {
  dark: {
    '--dock-menu': 'rgba(40, 37, 47, 0.8)',
    '--dock-menu-edge': 'rgba(255, 255, 255, 0.13)',
    '--dock-menu-ink': '#f4f4f5',
    '--dock-menu-muted': 'rgba(244, 244, 245, 0.42)',
    '--dock-menu-separator': 'rgba(255, 255, 255, 0.1)',
    '--dock-menu-shadow': '0 18px 40px -12px rgba(0, 0, 0, 0.65), 0 3px 10px rgba(0, 0, 0, 0.3)',
    '--dock-accent': '#2997ff',
  },
  light: {
    '--dock-menu': 'rgba(248, 248, 250, 0.86)',
    '--dock-menu-edge': 'rgba(24, 24, 27, 0.1)',
    '--dock-menu-ink': '#18181b',
    '--dock-menu-muted': 'rgba(24, 24, 27, 0.4)',
    '--dock-menu-separator': 'rgba(24, 24, 27, 0.1)',
    '--dock-menu-shadow': '0 18px 40px -14px rgba(24, 24, 27, 0.3), 0 3px 10px rgba(24, 24, 27, 0.1)',
    '--dock-accent': '#0066cc',
  },
}

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect
const usable = (row?: DockMenuItem | null): row is DockMenuItem => !!row && !row.separator && !row.disabled
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max))

export function dockMenuTokens(theme: 'dark' | 'light') {
  return THEMES[theme] ?? THEMES.dark
}

const menuPath = (width: number, height: number) => {
  const r = MENU_RADIUS
  const p = (x: number, y: number) => `${(x + TAIL).toFixed(2)} ${(y + TAIL).toFixed(2)}`
  return [
    `M ${p(r, 0)}`,
    `L ${p(width - r, 0)} A ${r} ${r} 0 0 1 ${p(width, r)}`,
    `L ${p(width, height - r)} A ${r} ${r} 0 0 1 ${p(width - r, height)}`,
    `L ${p(r, height)} A ${r} ${r} 0 0 1 ${p(0, height - r)}`,
    `L ${p(0, r)} A ${r} ${r} 0 0 1 ${p(r, 0)} Z`,
  ].join(' ')
}

const CheckGlyph = () => (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const ChevronGlyph = () => (
  <svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M6 3.5L10.5 8 6 12.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export function DockMenu({
  rows,
  label,
  edge,
  tokens,
  leading,
  nested = false,
  focusFirst = false,
  closing = false,
  pressingRef,
  onSelect,
  onDismiss,
  onBack,
  onEnter,
  onExited,
}: DockMenuProps) {
  const outerRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const glassRef = useRef<HTMLSpanElement>(null)
  const shapeRef = useRef<SVGSVGElement>(null)
  const pathRef = useRef<SVGPathElement>(null)
  const highlightRef = useRef<HTMLSpanElement>(null)
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([])
  const frameRef = useRef<Frame | null>(null)
  const timerRef = useRef(0)
  const aliveRef = useRef(true)
  const reduceRef = useRef(false)
  const callbacks = useRef<MenuCallbacks>({})
  const [active, setActive] = useState(-1)
  const [sub, setSub] = useState<SubMenu | null>(null)
  const [blink, setBlink] = useState(false)
  const [chosen, setChosen] = useState(false)
  const checks = rows.some((row) => row && !row.separator && row.checked !== undefined)

  callbacks.current = { onSelect, onDismiss, onBack, onExited }

  useIsomorphicLayoutEffect(() => {
    const outer = outerRef.current
    const list = listRef.current
    const glass = glassRef.current
    const shape = pathRef.current
    if (!outer || !list || !glass || !shape) return undefined
    aliveRef.current = true
    const layers = [outer.firstElementChild, glass, shapeRef.current, list].filter((layer): layer is Element => Boolean(layer))
    const box = edge ?? { left: 0, right: 0, top: 0 }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    reduceRef.current = reduce
    const width = list.offsetWidth
    const height = list.offsetHeight
    const vw = document.documentElement.clientWidth
    const vh = document.documentElement.clientHeight
    const flip = box.right - 4 + width > vw - MARGIN && box.left + 4 - width >= MARGIN
    const left = flip ? box.left + 4 - width : box.right - 4
    const top = clamp(box.top - 5, MARGIN, vh - MARGIN - height)
    const path = menuPath(width, height)
    frameRef.current = { left, top, width, height }
    outer.style.left = `${left}px`
    outer.style.top = `${top}px`
    outer.style.transformOrigin = flip ? 'right top' : 'left top'
    outer.style.visibility = 'visible'
    glass.style.clipPath = `path('${path}')`
    shape.setAttribute('d', path)
    if (reduce) {
      layers.forEach((layer) => layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' }))
    } else {
      outer.animate([{ transform: `scale(${nested ? 0.94 : 0.82})` }, { transform: 'scale(1)' }], {
        duration: nested ? 220 : 340,
        easing: POP,
      })
      layers.forEach((layer) => layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: nested ? 120 : 160, easing: 'ease-out' }))
    }
    const field = list.querySelector('input')
    const first = rows.findIndex(usable)
    if (field instanceof HTMLElement) field.focus({ preventScroll: true })
    else if (focusFirst && first >= 0) {
      setActive(first)
      rowRefs.current[first]?.focus({ preventScroll: true })
    } else list.focus({ preventScroll: true })
    return () => {
      aliveRef.current = false
      window.clearTimeout(timerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!closing) return undefined
    const outer = outerRef.current
    const layers = [outer?.firstElementChild, glassRef.current, shapeRef.current, listRef.current].filter((layer): layer is Element =>
      Boolean(layer),
    )
    const duration = reduceRef.current ? 100 : 150
    let done = false
    const finish = () => {
      if (done || !aliveRef.current) return
      done = true
      callbacks.current.onExited?.()
    }
    if (outer && !reduceRef.current) {
      outer.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.96)' }], { duration, easing: 'ease-in', fill: 'forwards' })
    }
    layers.forEach((layer) => layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'ease-in', fill: 'forwards' }))
    const timer = window.setTimeout(finish, duration)
    return () => window.clearTimeout(timer)
  }, [closing])

  useIsomorphicLayoutEffect(() => {
    const highlight = highlightRef.current
    if (!highlight) return
    const row = rowRefs.current[active]
    if (!row || blink) {
      if (blink) highlight.style.transition = 'none'
      highlight.style.opacity = '0'
      return
    }
    const jump = highlight.style.opacity !== '1' || reduceRef.current
    if (jump) highlight.style.transition = 'none'
    highlight.style.transform = `translateY(${row.offsetTop}px)`
    highlight.style.height = `${row.offsetHeight}px`
    highlight.style.opacity = '1'
    if (jump) {
      void highlight.offsetHeight
      highlight.style.transition = ''
    }
  }, [active, blink])

  const activate = (index: number) => {
    setActive(index)
    rowRefs.current[index]?.focus({ preventScroll: true })
  }
  const openSub = (index: number, keyboard: boolean) => {
    window.clearTimeout(timerRef.current)
    const frame = frameRef.current
    const row = rowRefs.current[index]
    if (!frame || !row) return
    setSub({ index, keyboard, edge: { left: frame.left, right: frame.left + frame.width, top: frame.top + row.offsetTop } })
  }
  const closeSub = () => {
    window.clearTimeout(timerRef.current)
    setSub(null)
  }
  const choose = (index: number, keyboard: boolean) => {
    if (chosen) return
    const row = rows[index]
    setChosen(true)
    setActive(index)
    window.clearTimeout(timerRef.current)
    if (reduceRef.current) {
      callbacks.current.onSelect?.(row, keyboard)
      return
    }
    setBlink(true)
    window.setTimeout(() => aliveRef.current && setBlink(false), 70)
    window.setTimeout(() => aliveRef.current && callbacks.current.onSelect?.(row, keyboard), 150)
  }
  const enterRow = (index: number) => {
    if (chosen || active === index || !usable(rows[index])) return
    activate(index)
    window.clearTimeout(timerRef.current)
    if (rows[index].items?.length) {
      if (sub?.index !== index) timerRef.current = window.setTimeout(() => openSub(index, false), 120)
    } else if (sub) timerRef.current = window.setTimeout(closeSub, 220)
  }
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (chosen) return
    const { key } = event
    const order = rows.flatMap((row, i) => (usable(row) ? [i] : []))
    let handled = true
    if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
      if (order.length) {
        const at = order.indexOf(active)
        let next = order[0]
        if (key === 'End') next = order[order.length - 1]
        else if (key === 'ArrowDown') next = order[(at + 1) % order.length]
        else if (key === 'ArrowUp') next = order[at <= 0 ? order.length - 1 : at - 1]
        if (sub) closeSub()
        activate(next)
      }
    } else if (key === 'ArrowRight' && rows[active]?.items?.length) openSub(active, true)
    else if ((key === 'ArrowLeft' || key === 'Escape') && nested) callbacks.current.onBack?.()
    else if (key === 'Escape' || key === 'Tab') callbacks.current.onDismiss?.(true)
    else handled = false
    if (handled) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  const subRow = sub ? rows[sub.index] : null

  return (
    <>
      {createPortal(
        <div ref={outerRef} className="dock-menu" style={tokens as React.CSSProperties} data-dock-menu="">
          <span className="dock-menu-shadow" />
          <span ref={glassRef} className="dock-menu-glass" />
          <svg ref={shapeRef} className="dock-menu-shape" aria-hidden="true">
            <path ref={pathRef} />
          </svg>
          <div
            ref={listRef}
            className="dock-menu-list"
            role="menu"
            aria-label={label}
            tabIndex={-1}
            onKeyDown={onKeyDown}
            onPointerEnter={() => onEnter?.()}
            onPointerLeave={() => {
              if (sub || chosen) return
              setActive(-1)
              listRef.current?.focus({ preventScroll: true })
            }}
          >
            {leading}
            <span ref={highlightRef} className="dock-menu-highlight" />
            {rows.map((row, index) => {
              if (!row) return null
              if (row.separator) return <span key={index} className="dock-menu-separator" role="separator" />
              const lit = index === active && !blink
              const submenu = Boolean(row.items?.length)
              return (
                <button
                  key={index}
                  ref={(node) => {
                    rowRefs.current[index] = node
                  }}
                  type="button"
                  className="dock-menu-row"
                  role={row.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
                  aria-checked={row.checked !== undefined ? Boolean(row.checked) : undefined}
                  aria-disabled={row.disabled ? true : undefined}
                  aria-haspopup={submenu ? 'menu' : undefined}
                  aria-expanded={submenu ? sub?.index === index : undefined}
                  tabIndex={-1}
                  data-dock-row={index}
                  data-active={lit ? '' : undefined}
                  onPointerMove={() => enterRow(index)}
                  onPointerUp={() => {
                    if (!pressingRef?.current || !usable(row) || submenu) return
                    pressingRef.current = false
                    choose(index, false)
                  }}
                  onClick={(event) => {
                    if (chosen || !usable(row)) return
                    if (submenu) openSub(index, event.detail === 0)
                    else choose(index, event.detail === 0)
                  }}
                >
                  {checks ? <span className="dock-menu-check">{row.checked ? <CheckGlyph /> : null}</span> : null}
                  {row.icon ? <span className="dock-menu-icon">{row.icon}</span> : null}
                  <span className="dock-menu-text">{row.label}</span>
                  {row.shortcut ? <span className="dock-menu-shortcut">{row.shortcut}</span> : null}
                  {submenu ? (
                    <span className="dock-menu-chevron">
                      <ChevronGlyph />
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        </div>,
        document.body,
      )}
      {sub ? (
        <DockMenu
          key={sub.index}
          rows={subRow?.items ?? []}
          label={typeof subRow?.label === 'string' ? subRow.label : undefined}
          edge={sub.edge}
          tokens={tokens}
          nested
          focusFirst={sub.keyboard}
          closing={closing}
          pressingRef={pressingRef}
          onSelect={(row, keyboard) => callbacks.current.onSelect?.(row, keyboard)}
          onDismiss={(restore) => callbacks.current.onDismiss?.(restore)}
          onBack={() => {
            const index = sub.index
            closeSub()
            activate(index)
          }}
          onEnter={() => {
            window.clearTimeout(timerRef.current)
            setActive(sub.index)
          }}
        />
      ) : null}
    </>
  )
}
