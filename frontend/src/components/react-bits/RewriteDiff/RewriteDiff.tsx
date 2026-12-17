import { useState, useRef, useMemo, useLayoutEffect, type CSSProperties } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  Undo02Icon,
  Tick02Icon,
  Cancel01Icon,
  QuillWrite01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
} from '@hugeicons/core-free-icons'
import './RewriteDiff.css'

export interface RewriteDiffProps {
  original?: string
  suggestion?: string
  title?: string
  onChange?: (text: string, remaining: number) => void
  onComplete?: (text: string) => void
  addedColor?: string
  removedColor?: string
  surfaceColor?: string
  color?: string
  width?: number | string
  radius?: number
  duration?: number
  fontSize?: number
  strikeThrough?: boolean
  className?: string
  style?: CSSProperties
  undoLabel?: string
  rejectLabel?: string
  acceptLabel?: string
  previousLabel?: string
  nextLabel?: string
  reviewedLabel?: string
  noChangesLabel?: string
  spacingLabel?: string
  replaceLabel?: (before: string, after: string) => string
  removeLabel?: (before: string) => string
  insertLabel?: (after: string) => string
}

type Edit = { id: number; accept: boolean }
type Part = { before: string; after: string; id: number }

const tokens = (text: string) =>
  text.match(
    /\s+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[\p{L}\p{N}\p{M}]+(?:['’][\p{L}\p{N}\p{M}]+)*|[^\s]/gu
  ) ?? []

function compare(original: string, suggestion: string) {
  const a = tokens(original),
    b = tokens(suggestion)
  const parts: Part[] = []
  let count = 0
  const push = (before: string, after: string) => {
    const changed = before !== after
    const last = parts[parts.length - 1]
    if (last && (changed ? last.id >= 0 : last.id < 0)) {
      last.before += before
      last.after += after
    } else if (changed && last && parts.length > 1 && !last.before.trim()) {
      const prev = parts[parts.length - 2]
      prev.before += last.before + before
      prev.after += last.before + after
      parts.pop()
    } else {
      parts.push({ before, after, id: changed ? count++ : -1 })
    }
  }
  let i = 0,
    j = 0,
    m = a.length,
    n = b.length
  while (i < m && j < n && a[i] === b[j]) {
    i++
    j++
  }
  if (i) push(a.slice(0, i).join(''), b.slice(0, j).join(''))
  while (m > i && n > j && a[m - 1] === b[n - 1]) {
    m--
    n--
  }
  const cols = n - j + 1,
    rows = m - i + 1
  if (rows * cols > 1000000 || i === m || j === n) {
    if (i < m || j < n) push(a.slice(i, m).join(''), b.slice(j, n).join(''))
  } else {
    const lengths = new Uint32Array(rows * cols)
    const at = (x: number, y: number) => (m - x) * cols + n - y
    for (let x = m - 1; x >= i; x--) {
      for (let y = n - 1; y >= j; y--) {
        lengths[at(x, y)] =
          a[x] === b[y] ? 1 + lengths[at(x + 1, y + 1)] : Math.max(lengths[at(x + 1, y)], lengths[at(x, y + 1)])
      }
    }
    while (i < m || j < n) {
      if (i < m && j < n && a[i] === b[j]) push(a[i++], b[j++])
      else if (j === n || (i < m && lengths[at(i + 1, j)] >= lengths[at(i, j + 1)])) push(a[i++], '')
      else push('', b[j++])
    }
  }
  if (m < a.length) push(a.slice(m).join(''), b.slice(n).join(''))
  return { parts, count }
}

export default function RewriteDiff({
  original = 'We can meet on Friday to review the design.',
  suggestion = 'We can meet on Thursday to finalize the design.',
  title = 'Suggested edits',
  onChange,
  onComplete,
  addedColor = 'light-dark(#08714b, #70e1ac)',
  removedColor = 'light-dark(#b82838, #fc8d92)',
  surfaceColor = 'light-dark(#f5f5f6, #19191b)',
  color = 'light-dark(#18181b, #fafafa)',
  width = 408,
  radius = 22,
  duration = 260,
  fontSize = 16,
  strikeThrough = true,
  className = '',
  style,
  undoLabel = 'Undo',
  rejectLabel = 'Reject',
  acceptLabel = 'Accept',
  previousLabel = 'Previous edit',
  nextLabel = 'Next edit',
  reviewedLabel = 'Edits reviewed',
  noChangesLabel = 'No changes',
  spacingLabel = 'Change spacing',
  replaceLabel = (before, after) => `Replace ${before} with ${after}`,
  removeLabel = (before) => `Remove ${before}`,
  insertLabel = (after) => `Insert ${after}`,
}: RewriteDiffProps = {}) {
  const { parts, count } = useMemo(() => compare(original, suggestion), [original, suggestion])
  const [review, setReview] = useState<{ parts: Part[]; history: Edit[]; active: number }>({
    parts,
    history: [],
    active: 0,
  })
  if (review.parts !== parts) setReview({ parts, history: [], active: 0 })
  const { history, active } = review
  const decisions = new Map(history.map((edit) => [edit.id, edit.accept]))
  const pending = Array.from({ length: count }, (_, index) => index).filter((id) => !decisions.has(id))
  const index = pending.indexOf(active)
  const complete = pending.length === 0
  const reduced = useReducedMotion()
  const time = reduced ? 0 : Math.max(duration, 0) / 1000
  const spring = time ? { type: 'spring' as const, duration: time, bounce: 0.09 } : { duration: 0 }
  const fade = { duration: time * 0.55 }
  const undo = useRef<HTMLButtonElement>(null)
  const accept = useRef<HTMLButtonElement>(null)
  const focus = useRef(false)
  useLayoutEffect(() => {
    if (!focus.current) return
    focus.current = false
    ;(complete ? undo : accept).current?.focus({ preventScroll: true })
  }, [complete, history])

  const move = (id: number) => setReview({ ...review, active: id })
  const step = (dir: number) => move(pending[(index + dir + pending.length) % pending.length])
  const commit = (next: Edit[], id: number) => {
    const accepted = new Set(next.filter((edit) => edit.accept).map((edit) => edit.id))
    const text = parts.map((part) => (accepted.has(part.id) ? part.after : part.before)).join('')
    focus.current = next.length === count || next.length === 0 || complete
    setReview({ parts, history: next, active: id })
    onChange?.(text, count - next.length)
    if (next.length === count) onComplete?.(text)
  }
  const decide = (accepted: boolean) => {
    if (complete) return
    commit([...history, { id: active, accept: accepted }], pending[index + 1] ?? pending[0])
  }
  const revert = () => {
    const last = history[history.length - 1]
    if (last) commit(history.slice(0, -1), last.id)
  }
  const icon = (glyph: typeof Tick02Icon, size = 17) => (
    <HugeiconsIcon icon={glyph} size={size} color="currentColor" strokeWidth={1.8} />
  )
  return (
    <div
      className={`rewrite-diff${className ? ` ${className}` : ''}`}
      style={
        {
          '--rd-bg': surfaceColor,
          '--rd-ink': color,
          '--rd-added': addedColor,
          '--rd-removed': removedColor,
          '--rd-radius': `${radius}px`,
          width,
          ...style,
        } as CSSProperties
      }
      role="group"
      aria-label={title}
      onKeyDown={(event) => {
        if (!complete && pending.length > 1 && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
          event.preventDefault()
          step(event.key === 'ArrowRight' ? 1 : -1)
        }
      }}
    >
      <div className="rewrite-diff__header">
        <div className="rewrite-diff__heading">
          {icon(complete ? Tick02Icon : QuillWrite01Icon, 18)}{' '}
          {complete ? (count ? reviewedLabel : noChangesLabel) : title}
        </div>
        {!complete && (
          <div className="rewrite-diff__pager">
            <button
              type="button"
              className="rewrite-diff__tap rewrite-diff__nav"
              disabled={pending.length < 2}
              aria-label={previousLabel}
              onClick={() => step(-1)}
            >
              {icon(ArrowLeft01Icon, 15)}
            </button>
            <span className="rewrite-diff__position">
              {index + 1} / {pending.length}
            </span>
            <button
              type="button"
              className="rewrite-diff__tap rewrite-diff__nav"
              disabled={pending.length < 2}
              aria-label={nextLabel}
              onClick={() => step(1)}
            >
              {icon(ArrowRight01Icon, 15)}
            </button>
          </div>
        )}
        {complete && count > 0 && (
          <button
            type="button"
            className="rewrite-diff__tap rewrite-diff__undo"
            ref={undo}
            style={{ marginRight: 0 }}
            onClick={revert}
          >
            {icon(Undo02Icon, 16)} {undoLabel}
          </button>
        )}
      </div>
      <div className="rewrite-diff__text" style={{ fontSize }}>
        {parts.map(({ before, after, id }, i) => {
          if (id === -1) {
            if (reduced || original.length > 900) return before
            return before.split(/(\s+)/).map((word, w) =>
              word.trim() ? (
                <motion.span key={`${i}:${w}`} layout="position" transition={spring} className="rewrite-diff__word">
                  {word}
                </motion.span>
              ) : (
                word
              )
            )
          }
          const chosen = decisions.get(id)
          if (chosen !== undefined) {
            const value = chosen ? after : before
            return (
              <motion.span
                key={i}
                className="rewrite-diff__word"
                layout={reduced ? false : 'position'}
                initial={reduced ? false : { opacity: 0.3, y: chosen ? 3 : -3, filter: 'blur(3px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ ...spring, opacity: fade }}
              >
                {value}
              </motion.span>
            )
          }
          const del = before.trim(),
            ins = after.trim()
          return (
            <motion.button
              type="button"
              key={i}
              layout={reduced ? false : 'position'}
              className="rewrite-diff__change"
              data-edit={id}
              aria-pressed={id === active}
              aria-label={
                del && ins ? replaceLabel(del, ins) : del ? removeLabel(del) : ins ? insertLabel(ins) : spacingLabel
              }
              onClick={() => move(id)}
              onFocus={() => move(id)}
              initial={false}
              animate={{ opacity: id === active ? 1 : 0.84 }}
              transition={{ ...spring, opacity: fade }}
            >
              {(del || (!del && before)) && (
                <span
                  className="rewrite-diff__removed"
                  style={{ textDecorationLine: strikeThrough ? 'line-through' : 'none' }}
                >
                  {del || '␣'}
                </span>
              )}
              {before && after ? ' ' : null}
              {(ins || (!ins && after)) && <span className="rewrite-diff__inserted">{ins || '␣'}</span>}
            </motion.button>
          )
        })}
      </div>
      <motion.div
        inert={complete}
        aria-hidden={complete}
        className="rewrite-diff__clip"
        initial={false}
        animate={{ height: complete ? 0 : 'auto', opacity: complete ? 0 : 1 }}
        transition={{ ...spring, opacity: fade }}
      >
        <div className="rewrite-diff__actions">
          <button
            type="button"
            className="rewrite-diff__tap rewrite-diff__undo"
            disabled={!history.length}
            onClick={revert}
          >
            {icon(Undo02Icon, 16)} {undoLabel}
          </button>
          <button type="button" className="rewrite-diff__tap rewrite-diff__reject" onClick={() => decide(false)}>
            {icon(Cancel01Icon, 15)}
            {rejectLabel}
          </button>
          <button
            type="button"
            ref={accept}
            className="rewrite-diff__tap rewrite-diff__accept"
            onClick={() => decide(true)}
          >
            {icon(Tick02Icon, 17)}
            {acceptLabel}
          </button>
        </div>
      </motion.div>
    </div>
  )
}