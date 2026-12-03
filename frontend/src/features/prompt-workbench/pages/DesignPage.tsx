import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'

import LatticeLoader from '@/components/react-bits/LatticeLoader/LatticeLoader'

import { useToastContext } from '@/App'
import {
  designPromptStream,
  StreamAbortError,
  type StreamEvent,
} from '@/features/prompt-workbench/api/optimize'
import { createPromptItem } from '@/features/prompt-workbench/api/library'
import { PromptMarkdownPreview } from '@/features/prompt-workbench/components/PromptMarkdownPreview'
import { usePromptModelSelection } from '@/features/prompt-workbench/stores/modelSelection'
import { cn } from '@/lib/utils'
import { btnGhost, btnPrimary, field, segment, segmentItem } from '@/features/prompt-workbench/ui'

export function DesignPage() {
  const toast = useToastContext()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const providerId = usePromptModelSelection((s) => s.providerId)
  const [goal, setGoal] = useState('')
  const [notes, setNotes] = useState('')
  const [result, setResult] = useState('')
  const [loading, setLoading] = useState(false)
  const [streaming, setStreaming] = useState(false)
  const [streamHint, setStreamHint] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit')
  const abortRef = useRef<AbortController | null>(null)
  const streamBufRef = useRef('')
  const streamRafRef = useRef<number | null>(null)
  const streamFirstDeltaRef = useRef(true)

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  function resetStreamUi() {
    if (streamRafRef.current != null) {
      cancelAnimationFrame(streamRafRef.current)
      streamRafRef.current = null
    }
    streamBufRef.current = ''
    streamFirstDeltaRef.current = true
    setStreamHint(null)
  }

  function handleStreamEvent(event: StreamEvent) {
    if (event.type === 'start') {
      setStreamHint('已连接，等待模型输出…')
      return
    }
    if (event.type === 'status') {
      setStreamHint(event.message)
      return
    }
    if (event.type === 'delta') {
      setStreamHint(null)
      if (streamFirstDeltaRef.current) {
        streamFirstDeltaRef.current = false
        flushSync(() => setResult((prev) => prev + event.text))
        return
      }
      streamBufRef.current += event.text
      if (streamRafRef.current == null) {
        streamRafRef.current = requestAnimationFrame(() => {
          const chunk = streamBufRef.current
          streamBufRef.current = ''
          streamRafRef.current = null
          if (chunk) setResult((prev) => prev + chunk)
        })
      }
      return
    }
    if (event.type === 'done') {
      if (streamRafRef.current != null) {
        cancelAnimationFrame(streamRafRef.current)
        streamRafRef.current = null
      }
      const pending = streamBufRef.current
      streamBufRef.current = ''
      setStreamHint(null)
      setResult(event.result || pending)
    }
  }

  function stopStreaming() {
    abortRef.current?.abort()
  }

  async function run() {
    if (!goal.trim()) {
      toast.warning('请填写设计目标')
      return
    }
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    setLoading(true)
    setStreaming(true)
    setResult('')
    setViewMode('edit')
    resetStreamUi()
    setStreamHint('正在连接模型…')
    try {
      const res = await designPromptStream(
        {
          goal,
          notes: notes || undefined,
          provider_id: providerId,
        },
        handleStreamEvent,
        ac.signal
      )
      setResult(res.result)
      toast.success('设计完成')
    } catch (err) {
      if (err instanceof StreamAbortError) {
        if (err.reason === 'cancel') {
          toast.warning('已停止生成')
          return
        }
        toast.error(err.message)
        return
      }
      if ((err as Error).name === 'AbortError') return
      toast.error(err instanceof Error ? err.message : '设计失败')
    } finally {
      if (abortRef.current === ac) {
        resetStreamUi()
        setLoading(false)
        setStreaming(false)
      }
    }
  }

  return (
    <div
      className="flex h-full min-h-0 flex-col overflow-y-auto min-[1100px]:flex-row min-[1100px]:overflow-hidden"
      data-testid="prompt-design-page"
    >
      <aside className="mx-auto flex w-full max-w-[760px] flex-col gap-4 px-5 py-8 min-[1100px]:w-[300px] min-[1100px]:max-w-none min-[1100px]:shrink-0 min-[1100px]:overflow-y-auto min-[1100px]:px-4 min-[1100px]:py-6">
        <div>
          <h2 className="text-[28px] font-semibold leading-tight tracking-[-0.022em] min-[1100px]:text-[22px]">设计 Prompt</h2>
          <p className="mt-1 text-[15px] text-[#6e6e73] dark:text-[#a1a1a6]">根据目标写出可复用 Prompt（流式生成）</p>
        </div>

        <section className="flex flex-col gap-3">
          <label className="flex min-h-0 flex-[1.2] flex-col text-sm">
            <span className="mb-1.5 shrink-0 text-muted-foreground">设计目标</span>
            <textarea
              className={cn(field, 'min-h-[6rem] flex-1 resize-none py-2')}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              data-swarm-target=""
              aria-label="设计目标"
            />
          </label>
          <label className="flex min-h-0 flex-1 flex-col text-sm">
            <span className="mb-1.5 shrink-0 text-muted-foreground">补充约束（可选）</span>
            <textarea
              className={cn(field, 'min-h-[4rem] flex-1 resize-none py-2')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="受众、语气、输出格式…"
              data-swarm-target=""
              aria-label="补充约束"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={cn(btnPrimary, 'min-w-[8rem]')}
              disabled={loading}
              onClick={() => void run()}
            >
              {streaming ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  生成中…
                </span>
              ) : loading ? (
                '处理中…'
              ) : (
                '生成 Prompt'
              )}
            </button>
            {streaming ? (
              <button type="button" className={btnGhost} onClick={stopStreaming}>
                停止
              </button>
            ) : null}
          </div>
        </section>
      </aside>

        <section className="mx-auto flex w-full max-w-[760px] min-h-[16rem] flex-col gap-3 px-5 pb-8 min-[1100px]:max-w-none min-[1100px]:min-h-0 min-[1100px]:flex-1 min-[1100px]:overflow-hidden min-[1100px]:p-6">
          <div className="flex shrink-0 items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-muted-foreground">
              生成结果
              {streaming ? (
                <span className="ml-2 text-xs font-normal">
                  {streamHint || '流式输出中'}
                </span>
              ) : null}
            </h3>
            <div className={segment} role="group" aria-label="结果视图">
              <button
                type="button"
                className={segmentItem(viewMode === 'edit')}
                aria-pressed={viewMode === 'edit'}
                onClick={() => setViewMode('edit')}
              >
                编辑
              </button>
              <button
                type="button"
                className={segmentItem(viewMode === 'preview')}
                aria-pressed={viewMode === 'preview'}
                onClick={() => setViewMode('preview')}
              >
                预览
              </button>
            </div>
          </div>

          <div className="relative flex min-h-[8rem] flex-1 flex-col lg:min-h-0">
            {streaming && !result ? (
              <div
                className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-md border border-dashed border-border bg-muted/30"
                role="status"
              >
                <LatticeLoader
                  status="working"
                  label={streamHint || '生成中'}
                  doneLabel="完成"
                  errorLabel="失败"
                  pattern="orbit"
                  shape="round"
                  showTimer
                />
                <button type="button" className={btnGhost} onClick={stopStreaming}>
                  停止
                </button>
              </div>
            ) : null}
            {viewMode === 'preview' ? (
              <PromptMarkdownPreview
                text={result}
                className="min-h-[8rem] flex-1 lg:min-h-0"
                empty="生成后可在此预览结构"
              />
            ) : (
              <textarea
                className={cn(field, 'min-h-[8rem] flex-1 resize-none py-2 lg:min-h-0')}
                value={result}
                onChange={(e) => setResult(e.target.value)}
                readOnly={streaming}
                data-swarm-target=""
                placeholder="生成结果将流式显示在这里，可直接编辑"
                aria-label="生成结果"
              />
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btnGhost}
              disabled={!result || streaming}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(result)
                  toast.success('已复制')
                } catch {
                  toast.error('复制失败')
                }
              }}
            >
              复制
            </button>
            <button
              type="button"
              className={btnGhost}
              disabled={!result || streaming}
              onClick={async () => {
                try {
                  await createPromptItem({
                    title: `设计 ${new Date().toLocaleString()}`,
                    body: result,
                  })
                  await queryClient.invalidateQueries({ queryKey: ['prompt-items'] })
                  toast.success('已存入库（仍可继续编辑）')
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : '存库失败')
                }
              }}
            >
              保存到库
            </button>
            <button
              type="button"
              className={btnGhost}
              disabled={!result || streaming}
              onClick={() =>
                navigate('/prompt/optimize', { state: { source: result } })
              }
            >
              送到优化
            </button>
          </div>
        </section>
    </div>
  )
}
