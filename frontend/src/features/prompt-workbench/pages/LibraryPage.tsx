import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Copy, Pencil, Pin, Trash2, Wand2 } from 'lucide-react'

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

const btnIcon =
  'apple-press inline-flex h-8 items-center gap-1 rounded-full bg-black/[0.05] px-3 text-xs hover:bg-black/[0.08] dark:bg-white/10 dark:hover:bg-white/16'

export function LibraryPage() {
  const toast = useToastContext()
  const token = useAuthStore((s) => s.token)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<PromptItem | null>(null)
  const [form, setForm] = useState({
    title: '',
    body: '',
    category: '',
    tags: '',
  })
  const [fillBody, setFillBody] = useState<string | null>(null)

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['prompt-items', q],
    queryFn: () => listPromptItems(q ? { q } : undefined),
    enabled: Boolean(token),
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
      setForm({ title: '', body: '', category: '', tags: '' })
      toast.success(editing ? '已更新' : '已创建')
    },
    onError: (err: Error) => toast.error(err.message || '保存失败'),
  })

  async function copyText(text: string) {
    await navigator.clipboard.writeText(text)
    toast.success('已复制')
  }

  return (
    <div
      className="flex h-full min-h-0 flex-col overflow-hidden min-[1100px]:flex-row"
      data-testid="prompt-library-page"
    >
        <section className="flex max-h-[40%] min-h-[12rem] w-full flex-col border-b border-black/10 min-[1100px]:max-h-none min-[1100px]:w-[300px] min-[1100px]:shrink-0 min-[1100px]:border-b-0 min-[1100px]:border-r dark:border-white/10">
          <div className="shrink-0 space-y-3 px-4 py-4">
            <h2 className="text-[22px] font-semibold tracking-[-0.022em]">我的 Prompt</h2>
            <input
              className={cn(field, 'h-9')}
              placeholder="搜索标题或内容"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="搜索 Prompt"
            />
          </div>
          <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
            {isLoading ? (
              <li className="px-1 text-sm text-muted-foreground">加载中…</li>
            ) : items.length === 0 ? (
              <li className="px-1 text-sm text-muted-foreground">暂无 Prompt</li>
            ) : (
              items.map((item) => (
                <li key={item.id}>
                  <article
                    className={cn(
                      'rounded-lg border border-border/70 bg-background/60 p-3',
                      !item.enabled && 'opacity-60'
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-semibold">{item.title}</h4>
                      {item.pinned ? (
                        <Pin className="h-3.5 w-3.5 text-primary" aria-label="已置顶" />
                      ) : null}
                      {item.category ? (
                        <span className="rounded-md border border-border px-2 py-0.5 text-xs text-muted-foreground">
                          {item.category}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-muted-foreground">
                      {item.body}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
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
                        onClick={() => {
                          setEditing(item)
                          setForm({
                            title: item.title,
                            body: item.body,
                            category: item.category ?? '',
                            tags: item.tags.join(', '),
                          })
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" /> 编辑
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
                      <button
                        type="button"
                        className={cn(
                          btnIcon,
                          'border-destructive/40 text-destructive hover:bg-destructive/10'
                        )}
                        onClick={async () => {
                          await deletePromptItem(item.id)
                          await queryClient.invalidateQueries({ queryKey: ['prompt-items'] })
                          toast.success('已删除')
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> 删除
                      </button>
                    </div>
                  </article>
                </li>
              ))
            )}
          </ul>
        </section>

        <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto px-6 py-6">
          <h3 className="text-[22px] font-semibold tracking-[-0.022em]">
            {editing ? '编辑 Prompt' : '新建 Prompt'}
          </h3>
          <input
            className={cn(field, 'h-10 shrink-0')}
            placeholder="标题"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          />
          <textarea
            className={cn(field, 'min-h-[16rem] flex-1 resize-none py-3 text-[16px] leading-relaxed')}
            placeholder="正文，可用 {{audience}} 这类变量"
            value={form.body}
            onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
          />
          <div className="grid shrink-0 gap-2 sm:grid-cols-2">
            <input
              className={cn(field, 'h-9')}
              placeholder="分类"
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
            />
            <input
              className={cn(field, 'h-9')}
              placeholder="标签（逗号分隔）"
              value={form.tags}
              onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
            />
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              className={btnPrimary}
              disabled={!form.title.trim() || !form.body.trim() || saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              {editing ? '保存修改' : '创建'}
            </button>
            {editing ? (
              <button
                type="button"
                className={btnGhost}
                onClick={() => {
                  setEditing(null)
                  setForm({ title: '', body: '', category: '', tags: '' })
                }}
              >
                取消
              </button>
            ) : null}
          </div>
        </section>

      <VariableFillDialog
        body={fillBody ?? ''}
        open={fillBody != null}
        onClose={() => setFillBody(null)}
        onFilled={(text) => void copyText(text)}
      />
    </div>
  )
}
