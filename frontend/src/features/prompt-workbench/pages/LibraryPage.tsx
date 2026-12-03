import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Copy, Pin, Plus, Trash2, Wand2 } from 'lucide-react'

import { useToastContext } from '@/App'
import {
  createPromptItem,
  deletePromptItem,
  listPromptItems,
  updatePromptItem,
  type PromptItem,
} from '@/features/prompt-workbench/api/library'
import { VariableFillDialog } from '@/features/prompt-workbench/components/VariableFillDialog'
import { extractVariables } from '@/features/prompt-workbench/domain/variables'
import { useAuthStore } from '@/stores/auth'
import { cn } from '@/lib/utils'
import { btnGhost, btnPrimary, field } from '@/features/prompt-workbench/ui'
import AnimatedList, { type AnimatedListItem } from '@/components/react-bits/AnimatedList/AnimatedList'
import { useListTheme } from '@/components/react-bits/AnimatedList/useListTheme'
import HoldButton from '@/components/react-bits/HoldButton/HoldButton'

const btnIcon =
  'apple-press inline-flex h-8 items-center gap-1 rounded-full bg-black/[0.05] px-3 text-xs hover:bg-black/[0.08] dark:bg-white/10 dark:hover:bg-white/16'

const emptyForm = { title: '', body: '', category: '', tags: '' }

type TipDraft = { title: string; body: string; category: string; tags: string }
type TipField = keyof TipDraft

function draftFromItem(item: PromptItem): TipDraft {
  return {
    title: item.title,
    body: item.body,
    category: item.category ?? '',
    tags: item.tags.join(', '),
  }
}

export function LibraryPage() {
  const toast = useToastContext()
  const token = useAuthStore((s) => s.token)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [q, setQ] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [editing, setEditing] = useState<PromptItem | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [fillBody, setFillBody] = useState<string | null>(null)
  const [tip, setTip] = useState<{
    id: number
    left: number
    top: number
    width: number
    maxHeight: number
    above: boolean
    arrowLeft: number
  } | null>(null)
  const [draft, setDraft] = useState<TipDraft | null>(null)
  const tipAnchor = useRef<HTMLElement | null>(null)
  const listTheme = useListTheme()

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['prompt-items'],
    queryFn: () => listPromptItems(),
    enabled: Boolean(token),
  })
  const list = Array.isArray(items) ? items : []
  const categories = [...new Set(list.map((item) => item.category).filter(Boolean))].sort() as string[]
  const hasUncategorized = list.some((item) => !item.category)
  const categoryItems: AnimatedListItem[] = [
    { id: 'all', title: '全部' },
    ...categories.map((name) => ({ id: name, title: name })),
    ...(hasUncategorized ? [{ id: 'none', title: '未分类' }] : []),
  ]
  const categoryIndex = Math.max(
    0,
    categoryItems.findIndex((item) => {
      if (typeof item !== 'object') return false
      if (category === null) return item.id === 'all'
      if (category === '') return item.id === 'none'
      return item.id === category
    }),
  )
  const needle = q.trim().toLowerCase()
  const visible = list.filter((item) => {
    if (category === '' && item.category) return false
    if (category && item.category !== category) return false
    if (!needle) return true
    return `${item.title}\n${item.body}`.toLowerCase().includes(needle)
  })

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        title: form.title.trim(),
        body: form.body,
        category: form.category.trim() || null,
        tags: form.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      }
      if (editing) return updatePromptItem(editing.id, payload)
      return createPromptItem(payload)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['prompt-items'] })
      setEditing(null)
      setEditorOpen(false)
      setForm(emptyForm)
      toast.success(editing ? '已更新' : '已创建')
    },
    onError: (err: Error) => toast.error(err.message || '保存失败'),
  })

  async function copyText(text: string) {
    await navigator.clipboard.writeText(text)
    toast.success('已复制')
  }

  function openCreate() {
    setEditing(null)
    setForm(emptyForm)
    setEditorOpen(true)
  }

  function placeTip(anchor: HTMLElement, item: PromptItem) {
    const list = anchor.closest('ul')
    if (!list) return null
    const listRect = list.getBoundingClientRect()
    const rect = anchor.getBoundingClientRect()
    if (rect.bottom < listRect.top + 8 || rect.top > listRect.bottom - 8) return null
    let originX = 0
    let originY = 0
    let node = anchor.parentElement
    while (node) {
      const style = getComputedStyle(node)
      if (style.transform !== 'none' || style.filter !== 'none' || style.perspective !== 'none') {
        const box = node.getBoundingClientRect()
        originX = box.left
        originY = box.top
        break
      }
      node = node.parentElement
    }
    const width = Math.min(680, listRect.width - 48)
    const gap = 10
    const spaceBelow = listRect.bottom - rect.bottom - gap - 8
    const spaceAbove = rect.top - listRect.top - gap - 8
    const above = spaceBelow < 140 && spaceAbove > spaceBelow
    const maxHeight = Math.max(160, Math.min(480, above ? spaceAbove : spaceBelow))
    let left = listRect.left + (listRect.width - width) / 2 - originX
    left = Math.max(listRect.left + 16 - originX, Math.min(left, listRect.right - width - 16 - originX))
    const arrowLeft = Math.max(18, Math.min(width - 18, rect.left + rect.width / 2 - originX - left))
    const top = (above ? rect.top - gap : rect.bottom + gap) - originY
    return { id: item.id, left, top, width, maxHeight, above, arrowLeft }
  }

  function closeTip() {
    tipAnchor.current = null
    setTip(null)
    setDraft(null)
  }

  function toggleTip(item: PromptItem, anchor: HTMLElement) {
    if (tip?.id === item.id) {
      closeTip()
      return
    }
    tipAnchor.current = anchor
    setDraft(draftFromItem(item))
    setTip(placeTip(anchor, item))
  }

  async function commitTipField(field: TipField) {
    const item = list.find((entry) => entry.id === tip?.id)
    if (!item || !draft) return
    const original = draftFromItem(item)
    if (draft[field] === original[field]) return
    if ((field === 'title' || field === 'body') && !draft[field].trim()) {
      toast.error(field === 'title' ? '标题不能为空' : '正文不能为空')
      setDraft({ ...draft, [field]: original[field] })
      return
    }
    if (!window.confirm('内容已修改，是否保存？')) {
      setDraft({ ...draft, [field]: original[field] })
      return
    }
    const payload =
      field === 'tags'
        ? { tags: draft.tags.split(',').map((tag) => tag.trim()).filter(Boolean) }
        : field === 'category'
          ? { category: draft.category.trim() || null }
          : field === 'title'
            ? { title: draft.title.trim() }
            : { body: draft.body }
    try {
      await updatePromptItem(item.id, payload)
      await queryClient.invalidateQueries({ queryKey: ['prompt-items'] })
      toast.success('已保存')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败')
      setDraft({ ...draft, [field]: original[field] })
    }
  }

  function closeEditor() {
    setEditorOpen(false)
    setEditing(null)
    setForm(emptyForm)
  }

  useEffect(() => {
    if (!editorOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeEditor()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editorOpen])

  useEffect(() => {
    if (!tip) return
    const onDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('[data-prompt-tip], [data-prompt-body]')) return
      const active = document.activeElement
      if (
        (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) &&
        active.closest('[data-prompt-tip]')
      ) {
        return
      }
      closeTip()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const active = document.activeElement
      if (
        active instanceof HTMLElement &&
        active.closest('[data-prompt-tip]') &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')
      ) {
        active.blur()
        return
      }
      closeTip()
    }
    const list = tipAnchor.current?.closest('ul')
    const onScroll = () => {
      const anchor = tipAnchor.current
      if (!anchor) return
      const item = list.find((entry) => entry.id === tip.id)
      if (!item) return
      const next = placeTip(anchor, item)
      if (!next) {
        const active = document.activeElement
        if (
          (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) &&
          active.closest('[data-prompt-tip]')
        ) {
          return
        }
        closeTip()
        return
      }
      setTip(next)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    list?.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      list?.removeEventListener('scroll', onScroll)
    }
  }, [tip, items])

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden min-[1024px]:flex-row" data-testid="prompt-library-page">
        <aside className="flex max-h-48 w-full shrink-0 flex-col gap-1 overflow-y-auto px-3 py-3 min-[1024px]:h-full min-[1024px]:max-h-none min-[1024px]:w-72 min-[1024px]:py-4">
          <h2 className="px-2 text-[22px] font-semibold tracking-[-0.022em]">我的 Prompt</h2>
          <p className="mb-2 mt-4 px-2 text-xs text-[#6e6e73]">分类</p>
          <AnimatedList
            key={categoryItems.map((item) => (typeof item === 'object' ? String(item.id) : item)).join('\n')}
            items={categoryItems}
            initialSelectedIndex={categoryIndex}
            animation="pop"
            frame={false}
            appearance="bar"
            theme={listTheme}
            width="100%"
            maxHeight="100%"
            gap={6}
            radius={12}
            showGradients={false}
            displayScrollbar={false}
            onItemSelect={(item) => {
              if (typeof item !== 'object') return
              if (item.id === 'all') setCategory(null)
              else if (item.id === 'none') setCategory('')
              else setCategory(String(item.id))
            }}
          />
        </aside>
        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-3 px-4 py-4">
            <input
              className={cn(field, 'h-10 min-w-0 flex-1 rounded-full')}
              placeholder="搜索标题或内容"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="搜索 Prompt"
            />
            <button
              type="button"
              className="apple-press ml-auto inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#1d1d1f] text-white hover:bg-black/80 min-[1024px]:h-9 min-[1024px]:w-9 dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white"
              aria-label="新建 Prompt"
              onClick={openCreate}
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <div key={category ?? 'all'} className="apple-tab-in flex min-h-0 flex-1 flex-col overflow-hidden">
          <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 pb-4">
            {isLoading ? (
              <li className="px-1 text-sm text-muted-foreground">加载中…</li>
            ) : visible.length === 0 ? (
              <li className="px-1 text-sm text-muted-foreground">暂无 Prompt</li>
            ) : (
              visible.map((item) => (
                <li key={item.id}>
                  <article
                    className={cn('px-1 py-3', !item.enabled && 'opacity-60')}
                  >
                    <div className="flex items-center gap-3">
                      <h4 className="flex min-w-0 flex-1 items-center gap-2 truncate font-semibold">
                        <span className="truncate">{item.title}</span>
                        {item.pinned ? (
                          <Pin className="h-3.5 w-3.5 shrink-0 text-primary" aria-label="已置顶" />
                        ) : null}
                      </h4>
                      <div className="flex shrink-0 flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        className={btnIcon}
                        onClick={() => {
                          if (extractVariables(item.body).length) setFillBody(item.body)
                          else void copyText(item.body)
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" /> 复制
                      </button>
                      <button
                        type="button"
                        className={btnIcon}
                        onClick={() =>
                          navigate('/prompt/optimize', { state: { source: item.body } })
                        }
                      >
                        <Wand2 className="h-3.5 w-3.5" /> 送到优化
                      </button>
                      <button
                        type="button"
                        className={btnIcon}
                        onClick={async () => {
                          await updatePromptItem(item.id, { pinned: !item.pinned })
                          await queryClient.invalidateQueries({ queryKey: ['prompt-items'] })
                        }}
                      >
                        <Pin className="h-3.5 w-3.5" /> {item.pinned ? '取消置顶' : '置顶'}
                      </button>
                      <HoldButton
                        doneLabel="已删除"
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        backgroundColor={listTheme === 'dark' ? '#27272a' : '#1d1d1f'}
                        fillColor="#5227FF"
                        textColor="#f5f5f5"
                        fillTextColor="#ffffff"
                        size="sm"
                        radius={14}
                        fillDirection="right"
                        holdTime={2000}
                        releaseTime={200}
                        pressScale={0.97}
                        wave
                        waveAmplitude={6}
                        glow
                        resetAfter={1200}
                        onHold={() => {
                          void deletePromptItem(item.id).then(async () => {
                            await queryClient.invalidateQueries({ queryKey: ['prompt-items'] })
                            toast.success('已删除')
                          })
                        }}
                      >
                        按住删除
                      </HoldButton>
                    </div>
                    </div>
                    <button
                      type="button"
                      data-prompt-body
                      className="mt-1 line-clamp-3 w-full text-left text-sm leading-5 text-[#6e6e73] dark:text-[#a1a1a6]"
                      onClick={(event) => toggleTip(item, event.currentTarget)}
                    >
                      {item.body}
                    </button>
                  </article>
                </li>
              ))
            )}
          </ul>
          </div>
        </section>

      {tip ? (
        <div
          data-prompt-tip
          tabIndex={0}
          className="fixed z-30 outline-none"
          style={{
            left: tip.left,
            top: tip.top,
            width: tip.width,
            transform: tip.above ? 'translateY(-100%)' : undefined,
          }}
          onMouseDown={(event) => {
            const target = event.target as HTMLElement
            if (target.closest('input, textarea, button')) return
            event.currentTarget.focus()
          }}
          onKeyDown={(event) => {
            if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'a') return
            if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
            event.preventDefault()
            event.stopPropagation()
            const text = event.currentTarget.querySelector('[data-prompt-tip-text]')
            if (!(text instanceof HTMLElement)) return
            const range = document.createRange()
            range.selectNodeContents(text)
            const selection = window.getSelection()
            selection?.removeAllRanges()
            selection?.addRange(range)
          }}
        >
          <span
            aria-hidden
            className={cn(
              'absolute z-10 h-2.5 w-2.5 -translate-x-1/2 rotate-45 bg-white dark:bg-[#1c1c1e]',
              tip.above ? '-bottom-[5px]' : '-top-[5px]'
            )}
            style={{ left: tip.arrowLeft }}
          />
          <div className="overflow-hidden rounded-xl border border-black/10 bg-white shadow-[0_8px_28px_rgba(0,0,0,0.12)] dark:border-white/10 dark:bg-[#1c1c1e]">
            <div
              data-prompt-tip-text
              className="flex flex-col gap-3 overflow-y-auto p-4 text-[#1d1d1f] select-text dark:text-[#f5f5f7]"
              style={{ maxHeight: tip.maxHeight }}
            >
              <input
                aria-label="标题"
                placeholder="标题"
                className={cn(field, 'h-9')}
                value={draft?.title ?? ''}
                onChange={(event) =>
                  setDraft((current) => (current ? { ...current, title: event.target.value } : current))
                }
                onBlur={() => void commitTipField('title')}
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  aria-label="分类"
                  placeholder="分类"
                  className={cn(field, 'h-9')}
                  value={draft?.category ?? ''}
                  onChange={(event) =>
                    setDraft((current) => (current ? { ...current, category: event.target.value } : current))
                  }
                  onBlur={() => void commitTipField('category')}
                />
                <input
                  aria-label="标签"
                  placeholder="标签，逗号分隔"
                  className={cn(field, 'h-9')}
                  value={draft?.tags ?? ''}
                  onChange={(event) =>
                    setDraft((current) => (current ? { ...current, tags: event.target.value } : current))
                  }
                  onBlur={() => void commitTipField('tags')}
                />
              </div>
              <textarea
                aria-label="正文"
                className="field-sizing-content min-h-24 w-full resize-none bg-transparent text-sm leading-6 outline-none"
                value={draft?.body ?? ''}
                onChange={(event) =>
                  setDraft((current) => (current ? { ...current, body: event.target.value } : current))
                }
                onBlur={() => void commitTipField('body')}
              />
            </div>
          </div>
        </div>
      ) : null}

      {editorOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? '编辑 Prompt' : '新建 Prompt'}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeEditor()
          }}
        >
          <div className="flex w-full max-w-lg flex-col gap-3 rounded-xl border border-border bg-card p-5 shadow-sm">
            <h3 className="text-[15px] font-semibold">
              {editing ? '编辑 Prompt' : '新建 Prompt'}
            </h3>
            <input
              className={cn(field, 'h-9 text-sm')}
              placeholder="标题"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
            <textarea
              className={cn(field, 'h-40 resize-none py-2 text-sm leading-6')}
              placeholder="正文，可用 {{audience}} 这类变量"
              value={form.body}
              onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                className={cn(field, 'h-9 text-sm')}
                placeholder="分类"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              />
              <input
                className={cn(field, 'h-9 text-sm')}
                placeholder="标签（逗号分隔）"
                value={form.tags}
                onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={closeEditor}>
                取消
              </button>
              <button
                type="button"
                className={btnPrimary}
                disabled={!form.title.trim() || !form.body.trim() || saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
              >
                {editing ? '保存修改' : '创建'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <VariableFillDialog
        body={fillBody ?? ''}
        open={fillBody != null}
        onClose={() => setFillBody(null)}
        onFilled={(text) => void copyText(text)}
      />
    </div>
  )
}
