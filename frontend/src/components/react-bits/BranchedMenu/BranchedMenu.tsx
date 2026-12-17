import React, { isValidElement, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import {
  CursorPointer01Icon,
  Download04Icon,
  Layers01Icon,
  Notification03Icon,
  PaintBoardIcon,
  Rocket01Icon,
  Settings02Icon,
  TextFontIcon,
} from '@hugeicons/core-free-icons'
import { WarmTooltipGroup } from '@/components/react-bits/WarmTooltip/WarmTooltip'

import './BranchedMenu.css'

export interface BranchedMenuChild {
  value: string
  label: string
  icon?: ReactNode | IconSvgElement
}

export interface BranchedMenuItem {
  label: string
  value?: string
  children?: BranchedMenuChild[]
}

export interface BranchedMenuProps {
  items?: BranchedMenuItem[]
  defaultOpen?: number | number[]
  defaultActive?: string
  onSelect?: (value: string, item: BranchedMenuChild | BranchedMenuItem) => void
  onToggle?: (index: number, open: boolean) => void
  onAdd?: (index: number) => void
  renderAdd?: (index: number) => ReactNode
  renderMenu?: (index: number) => ReactNode
  editingIndex?: number
  editingValue?: string
  onEditingChange?: (value: string) => void
  onEditingCommit?: () => void
  onEditingCancel?: () => void
  onReorder?: (from: number, to: number) => void
  color?: string
  accentColor?: string
  lineColor?: string
  width?: number
  rowHeight?: number
  indent?: number
  trunk?: number
  radius?: number
  lineWidth?: number
  fontSize?: number
  drawDuration?: number
  foldDuration?: number
  className?: string
}

const DEFAULT_ITEMS: BranchedMenuItem[] = [
  {
    label: 'Getting started',
    children: [
      { value: 'install', label: 'Installation', icon: Download04Icon },
      { value: 'quick', label: 'Quick start', icon: Rocket01Icon },
      { value: 'config', label: 'Configuration', icon: Settings02Icon },
      { value: 'theming', label: 'Theming', icon: PaintBoardIcon },
    ],
  },
  {
    label: 'Components',
    children: [
      { value: 'buttons', label: 'Buttons', icon: CursorPointer01Icon },
      { value: 'typography', label: 'Typography', icon: TextFontIcon },
      { value: 'overlays', label: 'Overlays', icon: Layers01Icon },
      { value: 'toasts', label: 'Toasts', icon: Notification03Icon },
    ],
  },
]
const PAD = 6
const MARK = 16

type DragState = {
  from: number
  to: number
  tops: number[]
  heights: number[]
  grab: number
  pointer: number
  settling: boolean
}

const shiftFor = (index: number, drag: DragState) => {
  const order = drag.tops.map((_, item) => item)
  const [moved] = order.splice(drag.from, 1)
  order.splice(Math.min(drag.to, order.length), 0, moved)
  let y = drag.tops[0] ?? 0
  const target = new Array<number>(order.length)
  for (const item of order) {
    target[item] = y
    y += drag.heights[item] ?? 0
  }
  if (index === drag.from && !drag.settling) return drag.pointer - drag.grab - (drag.tops[index] ?? 0)
  return (target[index] ?? 0) - (drag.tops[index] ?? 0)
}

const slotAt = (drag: DragState) => {
  const order = drag.tops.map((_, item) => item)
  const [moved] = order.splice(drag.from, 1)
  order.splice(Math.min(drag.to, order.length), 0, moved)
  let y = drag.tops[0] ?? 0
  let slot = order.length - 1
  for (let index = 0; index < order.length; index += 1) {
    const height = drag.heights[order[index]] ?? 0
    if (drag.pointer < y + height / 2) {
      slot = index
      break
    }
    y += height
  }
  return slot
}

const renderIcon = (icon: ReactNode | IconSvgElement) =>
  isValidElement(icon) ? icon : <HugeiconsIcon icon={icon as IconSvgElement} size={16} strokeWidth={1.8} />
const toSet = (open: number | number[]) => new Set(Array.isArray(open) ? open : open >= 0 ? [open] : [])

const BranchedMenu: React.FC<BranchedMenuProps> = ({
  items = DEFAULT_ITEMS,
  defaultOpen = 0,
  defaultActive = '',
  onSelect,
  onToggle,
  onAdd,
  renderAdd,
  renderMenu,
  editingIndex = -1,
  editingValue = '',
  onEditingChange,
  onEditingCommit,
  onEditingCancel,
  onReorder,
  color = '#f5f5f5',
  accentColor = '#f5f5f5',
  lineColor = '#3f3f46',
  width = 240,
  rowHeight = 36,
  indent = 40,
  trunk = 14,
  radius = 10,
  lineWidth = 1.5,
  fontSize = 14,
  drawDuration = 400,
  foldDuration = 300,
  className = '',
}) => {
  const [open, setOpen] = useState<Set<number>>(() => toSet(defaultOpen))
  const [active, setActive] = useState(() => {
    if (defaultActive) return defaultActive
    const first = items.find((it, i) => it.children && toSet(defaultOpen).has(i))
    return first?.children?.[0]?.value ?? ''
  })
  const navRef = useRef<HTMLElement>(null)
  const heads = useRef<(HTMLElement | null)[]>([])
  const markerRef = useRef<HTMLSpanElement>(null)
  const latest = useRef<{
    onSelect?: BranchedMenuProps['onSelect']
    onToggle?: BranchedMenuProps['onToggle']
    onAdd?: BranchedMenuProps['onAdd']
    renderAdd?: BranchedMenuProps['renderAdd']
    renderMenu?: BranchedMenuProps['renderMenu']
    onReorder?: BranchedMenuProps['onReorder']
  }>({})
  latest.current = { onSelect, onToggle, onAdd, renderAdd, renderMenu, onReorder }
  const dragRef = useRef<DragState | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)
  const suppressClick = useRef(false)
  const pendingOrder = useRef('')
  const itemKey = items.map((item) => item.value ?? item.label).join('|')
  const applyDrag = (next: DragState | null) => {
    dragRef.current = next
    setDrag(next)
  }
  const openKey = Array.isArray(defaultOpen) ? defaultOpen.join(',') : String(defaultOpen)
  useEffect(() => {
    setOpen((prev) => {
      const next = toSet(defaultOpen)
      if (prev.size === next.size && [...prev].every((index) => next.has(index))) return prev
      return next
    })
  }, [openKey, defaultOpen])
  useEffect(() => {
    if (!defaultActive) return
    setActive((prev) => (prev === defaultActive ? prev : defaultActive))
  }, [defaultActive])
  useLayoutEffect(() => {
    if (!drag?.settling || itemKey === pendingOrder.current) return
    pendingOrder.current = ''
    applyDrag(null)
  }, [drag, itemKey])

  const activeSection = items.findIndex((it) => it.children?.some((kid) => kid.value === active))
  const markerShown = activeSection >= 0 && open.has(activeSection)
  useLayoutEffect(() => {
    const place = (glide: boolean) => {
      const m = markerRef.current
      const el = heads.current[activeSection]
      if (!m) return
      const on = markerShown && el
      if (!glide) m.style.transition = 'none'
      if (on) m.style.top = `${el.offsetTop + (el.offsetHeight - MARK) / 2}px`
      m.toggleAttribute('data-on', Boolean(on))
      if (!glide) {
        void m.offsetHeight
        m.style.transition = ''
      }
    }
    place(true)
    let first = true
    const ro = new ResizeObserver(() => {
      if (first) {
        first = false
        return
      }
      place(false)
    })
    if (navRef.current) ro.observe(navRef.current)
    return () => ro.disconnect()
  }, [activeSection, markerShown, items, fontSize, rowHeight])

  const select = (value: string, item: BranchedMenuChild | BranchedMenuItem) => {
    setActive(value)
    latest.current.onSelect?.(value, item)
  }
  const toggle = (i: number) => {
    setOpen((prev) => {
      const next = new Set(prev)
      const isOpen = !next.has(i)
      if (isOpen) next.add(i)
      else next.delete(i)
      latest.current.onToggle?.(i, isOpen)
      return next
    })
  }

  const r = Math.min(radius, rowHeight / 2 - 2)
  const endX = indent - 8
  const rowY = (k: number) => PAD + k * rowHeight + rowHeight / 2
  const branch = (k: number) => `M ${trunk} ${rowY(k) - r} A ${r} ${r} 0 0 0 ${trunk + r} ${rowY(k)} H ${endX}`
  const reach = (k: number) => `M ${trunk} 0 V ${rowY(k) - r} A ${r} ${r} 0 0 0 ${trunk + r} ${rowY(k)} H ${endX}`
  const length = (k: number) => rowY(k) - r + (Math.PI * r) / 2 + (endX - trunk - r)

  return (
    <nav
      ref={navRef}
      className={`branched-menu${className ? ` ${className}` : ''}`}
      style={
        {
          '--bm-w': `${width}px`,
          '--bm-ink': color,
          '--bm-accent': accentColor,
          '--bm-line': lineColor,
          '--bm-font': `${fontSize}px`,
          '--bm-row': `${rowHeight}px`,
          '--bm-indent': `${indent}px`,
          '--bm-line-w': lineWidth,
          '--bm-draw': `${drawDuration}ms`,
          '--bm-fold': `${foldDuration}ms`,
        } as CSSProperties
      }
    >
      <span ref={markerRef} className="branched-menu__marker" aria-hidden="true" />
      {items.map((item, i) => {
        const kids = item.children
        const isOpen = kids ? open.has(i) : false
        const leafValue = item.value ?? item.label
        const leafActive = !kids && leafValue === active
        const bodyH = kids ? PAD * 2 + kids.length * rowHeight : 0
        const shift = drag ? shiftFor(i, drag) : 0
        const dragging = Boolean(drag && i === drag.from && !drag.settling)
        return (
          <div
            key={item.value ?? item.label}
            className="branched-menu__section"
            data-open={isOpen ? '' : undefined}
            data-dragging={dragging ? '' : undefined}
            style={drag ? { transform: `translateY(${shift}px)` } : undefined}
          >
            <div className="branched-menu__row">
              {i === editingIndex ? (
                <input
                  ref={(el) => {
                    heads.current[i] = el
                  }}
                  className="branched-menu__head branched-menu__rename"
                  data-swarm-target=""
                  value={editingValue}
                  autoFocus
                  aria-label="节点名称"
                  onChange={(event) => onEditingChange?.(event.target.value)}
                  onMouseDown={(event) => event.stopPropagation()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      onEditingCommit?.()
                    } else if (event.key === 'Escape') {
                      event.preventDefault()
                      onEditingCancel?.()
                    }
                  }}
                  onBlur={() => onEditingCommit?.()}
                />
              ) : (
              <button
                ref={(el) => {
                  heads.current[i] = el
                }}
                type="button"
                className="branched-menu__head"
                data-reorder={onReorder ? '' : undefined}
                title={onReorder ? '拖动排序，或按 Alt 加上下方向键' : undefined}
                aria-expanded={kids ? isOpen : undefined}
                aria-current={leafActive ? 'true' : undefined}
                data-active={leafActive ? '' : undefined}
                onPointerDown={(event) => {
                  if (event.button !== 0 || !onReorder || !navRef.current) return
                  const nav = navRef.current
                  const startX = event.clientX
                  const startY = event.clientY
                  const pointerId = event.pointerId
                  const begin = (clientX: number, clientY: number) => {
                    if (dragRef.current || Math.hypot(clientX - startX, clientY - startY) < 5) return false
                    const sections = [...nav.querySelectorAll<HTMLElement>('.branched-menu__section')]
                    const navTop = nav.getBoundingClientRect().top
                    const section = sections[i]
                    if (!section) return false
                    pendingOrder.current = itemKey
                    applyDrag({
                      from: i,
                      to: i,
                      tops: sections.map((node) => node.offsetTop),
                      heights: sections.map((node) => node.offsetHeight),
                      grab: clientY - section.getBoundingClientRect().top,
                      pointer: clientY - navTop,
                      settling: false,
                    })
                    return true
                  }
                  const move = (moved: PointerEvent) => {
                    if (moved.pointerId !== pointerId) return
                    if (!dragRef.current && !begin(moved.clientX, moved.clientY)) return
                    const current = dragRef.current
                    const navTop = nav.getBoundingClientRect().top
                    if (!current) return
                    const pointer = moved.clientY - navTop
                    const next = { ...current, pointer }
                    next.to = slotAt(next)
                    applyDrag(next)
                  }
                  const end = (ended: PointerEvent) => {
                    window.removeEventListener('pointermove', move)
                    window.removeEventListener('pointerup', end)
                    window.removeEventListener('pointercancel', end)
                    if (ended.pointerId !== pointerId) return
                    const current = dragRef.current
                    if (!current) return
                    suppressClick.current = true
                    if (current.from === current.to) {
                      applyDrag(null)
                      return
                    }
                    pendingOrder.current = itemKey
                    applyDrag({ ...current, settling: true })
                    latest.current.onReorder?.(current.from, current.to)
                    window.setTimeout(() => {
                      if (dragRef.current?.settling) applyDrag(null)
                    }, 700)
                  }
                  window.addEventListener('pointermove', move)
                  window.addEventListener('pointerup', end)
                  window.addEventListener('pointercancel', end)
                }}
                onClick={() => {
                  if (suppressClick.current) {
                    suppressClick.current = false
                    return
                  }
                  if (kids) toggle(i)
                  else select(leafValue, item)
                }}
              >
                {item.label}
              </button>
              )}
              <WarmTooltipGroup>
              {renderAdd ? (
                renderAdd(i)
              ) : onAdd ? (
                <button
                  type="button"
                  className="branched-menu__add"
                  aria-label={`导入到${item.label}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    latest.current.onAdd?.(i)
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                    <path d="M7 2v10M2 7h10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                  </svg>
                </button>
              ) : null}
              {renderMenu ? renderMenu(i) : null}
              </WarmTooltipGroup>
            </div>
            {kids ? (
              <div className="branched-menu__body">
                <div className="branched-menu__fold">
                  <div className="branched-menu__tree" style={{ height: bodyH }}>
                    <svg className="branched-menu__lines" width={indent} height={bodyH} aria-hidden="true">
                      {kids.length > 0 ? (
                        <path className="branched-menu__base" d={`M ${trunk} 0 V ${rowY(kids.length - 1) - r}`} />
                      ) : null}
                      {kids.map((kid, k) => (
                        <path key={kid.value} className="branched-menu__base" d={branch(k)} />
                      ))}
                      {kids.map((kid, k) => (
                        <path
                          key={`${kid.value}-reach`}
                          className="branched-menu__reach"
                          d={reach(k)}
                          style={{
                            strokeDasharray: length(k),
                            strokeDashoffset: kid.value === active ? 0 : length(k),
                          }}
                        />
                      ))}
                    </svg>
                    {kids.map((kid) => (
                      <button
                        key={kid.value}
                        type="button"
                        className="branched-menu__item"
                        aria-current={kid.value === active ? 'true' : undefined}
                        data-active={kid.value === active ? '' : undefined}
                        tabIndex={isOpen ? 0 : -1}
                        onClick={() => select(kid.value, kid)}
                      >
                        {kid.icon ? (
                          <span className="branched-menu__icon" aria-hidden="true">
                            {renderIcon(kid.icon)}
                          </span>
                        ) : null}
                        <span className="branched-menu__label">{kid.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )
      })}
    </nav>
  )
}

export default BranchedMenu
