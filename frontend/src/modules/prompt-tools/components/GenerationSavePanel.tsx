import { useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { useToastContext } from '@/App'
import StatusMark from '@/components/react-bits/StatusMark/StatusMark'
import ThoughtLine from '@/components/react-bits/ThoughtLine/ThoughtLine'
import { saveGeneratedPrompt, suggestPromptMeta, type GenerateKind, type SaveDestination } from '@/modules/prompt-tools/api/projects'
import { FlowSaveStepper } from '@/modules/prompt-tools/components/FlowDestinationPicker'
import { usePromptModelSelection } from '@/modules/prompt-tools/stores/modelSelection'
import { btnGhost, field } from '@/modules/prompt-tools/ui'

const DEST: { id: Extract<SaveDestination, 'library' | 'flow'>; label: string }[] = [
  { id: 'library', label: '存入 Prompt 库' },
  { id: 'flow', label: '存入流程' },
]

export function GenerationSavePanel({
  body,
  kind,
  source,
  active,
  stamp = 0,
  onDiscard,
  actions,
}: {
  body: string
  kind: GenerateKind
  source?: string
  active: boolean
  stamp?: number
  onDiscard?: () => void
  actions?: ReactNode
}) {
  const toast = useToastContext()
  const queryClient = useQueryClient()
  const providerId = usePromptModelSelection((s) => s.providerId)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('')
  const [explanation, setExplanation] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState<SaveDestination | null>(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const [pickingFlow, setPickingFlow] = useState(false)

  useEffect(() => {
    if (!active || !body.trim()) return
    let cancelled = false
    setLoading(true)
    setError('')
    void suggestPromptMeta({
      body,
      kind,
      source,
      provider_id: providerId,
    })
      .then((meta) => {
        if (cancelled) return
        setTitle(meta.title)
        setCategory(meta.category ?? '')
        setExplanation(meta.explanation)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : '标题生成失败，可以重试')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [active, stamp, kind, source, providerId, retryKey])

  async function save(
    destination: 'library' | 'flow',
    choice?: { projectId: number; flowId: number; flowName: string },
  ) {
    const cleanTitle = title.trim()
    if (!cleanTitle) {
      toast.warning('请先填写标题，不能只保存正文')
      return false
    }
    if (!body.trim()) {
      toast.warning('Prompt 正文不能为空')
      return false
    }
    if (destination === 'flow' && (choice == null)) {
      setPickingFlow(true)
      return false
    }
    setSaving(destination)
    try {
      const savedItem = await saveGeneratedPrompt({
        title: cleanTitle,
        body,
        category: category.trim() || null,
        tags: [],
        explanation,
        destination,
        kind,
        source_text: source,
        project_id: choice?.projectId ?? null,
        flow_id: choice?.flowId ?? null,
        node_id: null,
      })
      await queryClient.invalidateQueries({ queryKey: ['prompt-items'] })
      await queryClient.invalidateQueries({ queryKey: ['flow-project', choice?.projectId] })
      await queryClient.invalidateQueries({ queryKey: ['flow-detail', choice?.flowId] })
      const where = destination === 'library' ? 'Prompt 库' : `流程「${choice?.flowName ?? ''}」`
      setSaved(true)
      setPickingFlow(false)
      toast.success(`已保存「${savedItem.title}」到${where}`)
      return true
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败，请重试')
      return false
    } finally {
      setSaving(null)
    }
  }

  if (!active || !body.trim()) return null

  return (
    <div className="space-y-2 rounded-xl border border-black/10 p-3 dark:border-white/10" data-testid="generation-save-panel">
      {error ? (
        <p className="text-xs text-destructive">
          {error}
          <button type="button" className="ml-2 underline" onClick={() => setRetryKey((value) => value + 1)}>
            重试生成标题
          </button>
        </p>
      ) : null}
      <div className="flex items-start gap-3">
        <label className="min-w-0 flex-1 space-y-1">
          <span className="block text-xs text-muted-foreground">标题</span>
          <div className="relative">
            <input
              className={`${field} h-11 ${loading ? 'text-transparent' : ''}`}
              data-swarm-target=""
              value={title}
              onChange={(e) => { setSaved(false); setTitle(e.target.value) }}
              placeholder={loading ? '' : '填写标题'}
              aria-label="生成标题"
              disabled={loading}
            />
            {loading ? (
              <div className="pointer-events-none absolute inset-y-0 left-3 right-3 flex items-center overflow-hidden">
                <ThoughtLine
                  working
                  collapsible={false}
                  label="正在生成标题"
                  doneLabel="标题已生成"
                  showTimer
                  fontSize={14}
                />
              </div>
            ) : null}
          </div>
        </label>
        <label className="w-40 shrink-0 space-y-1">
          <span className="flex h-4 items-center justify-between gap-2 text-xs text-muted-foreground">
            分类
            {saving || saved ? (
              <StatusMark
                status={saving ? 'running' : 'done'}
                label={saving ? '保存中' : '已保存'}
                strike={false}
                size={14}
                fontSize={12}
              />
            ) : null}
          </span>
          <input
            className={`${field} h-11`}
            data-swarm-target=""
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="填写分类"
            aria-label="建议分类"
          />
        </label>
      </div>
      <label className="block space-y-1">
        <span className="block text-xs text-muted-foreground">说明</span>
        <textarea className={field} data-swarm-target="" value={explanation} onChange={(e) => setExplanation(e.target.value)} rows={2} placeholder="填写说明" aria-label="优化说明" />
      </label>
      {pickingFlow ? (
        <FlowSaveStepper
          busy={saving != null}
          onComplete={(choice) => {
            void save('flow', choice)
          }}
        />
      ) : null}
      <div className="flex flex-wrap gap-2">
        {DEST.map((item) => (
          <button
            key={item.id}
            type="button"
            className={btnGhost}
            disabled={loading || saving != null}
            onClick={() => {
              if (item.id === 'flow') {
                setPickingFlow((open) => !open)
                return
              }
              setPickingFlow(false)
              void save('library')
            }}
          >
            {saving === item.id ? '保存中…' : item.id === 'flow' && pickingFlow ? '收起' : item.label}
          </button>
        ))}
        {onDiscard ? (
          <button type="button" className={btnGhost} onClick={onDiscard}>
            放弃结果
          </button>
        ) : null}
        {actions ? <div className="ml-auto flex flex-wrap gap-2">{actions}</div> : null}
      </div>
    </div>
  )
}
