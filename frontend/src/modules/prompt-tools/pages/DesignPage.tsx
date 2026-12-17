import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import ThoughtLine from '@/components/react-bits/ThoughtLine/ThoughtLine'

import { useToastContext } from '@/App'
import {
  designPromptStream,
  StreamAbortError,
  type StreamEvent,
} from '@/modules/prompt-tools/api/optimize'
import { readFlowTarget } from '@/modules/prompt-tools/flowTarget'
import { GenerationSavePanel } from '@/modules/prompt-tools/components/GenerationSavePanel'
import { PromptScopeGate } from '@/modules/prompt-tools/components/PromptScopeGate'
import { PromptDesignReview } from '@/modules/prompt-tools/components/PromptResultNotes'
import { findPromptBlockers } from '@/modules/prompt-tools/domain/promptScope'
import { usePromptModelSelection } from '@/modules/prompt-tools/stores/modelSelection'
import { cn } from '@/lib/utils'
import { btnGhost, btnPrimary, field } from '@/modules/prompt-tools/ui'

export function DesignPage() {
  const toast = useToastContext()
  const navigate = useNavigate()
  const providerId = usePromptModelSelection((s) => s.providerId)
  const [goal, setGoal] = useState('')
  const [notes, setNotes] = useState('')
  const [scopeDismissed, setScopeDismissed] = useState(false)
  const [result, setResult] = useState('')
  const [loading, setLoading] = useState(false)
  const [streaming, setStreaming] = useState(false)
  const [streamHint, setStreamHint] = useState<string | null>(null)
  const [stamp, setStamp] = useState(0)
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

  useEffect(() => {
    setScopeDismissed(false)
  }, [goal])

  async function run(confirmedNotes?: string) {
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
    resetStreamUi()
    setStreamHint('正在连接模型…')
    try {
      const res = await designPromptStream(
        {
          goal,
          notes: (confirmedNotes ?? notes) || undefined,
          provider_id: providerId,
          flow_id: readFlowTarget()?.flowId ?? null,
          use_flow_context: true,
        },
        handleStreamEvent,
        ac.signal
      )
      setResult(res.result)
      setStamp((value) => value + 1)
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
          <p className="mt-1 text-[15px] text-muted-foreground">根据目标写出可复用 Prompt（流式生成）</p>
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
          <PromptScopeGate
            text={goal}
            dismissed={scopeDismissed}
            onDismiss={() => {
              setScopeDismissed(true)
              void run()
            }}
            onConfirm={(answer) => {
              const next = notes.trim() ? `${notes.trim()}；已确认：${answer}` : `已确认：${answer}`
              setNotes(next)
              setScopeDismissed(true)
              void run(next)
            }}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={cn(btnPrimary, 'min-w-[8rem]')}
              disabled={loading || (!scopeDismissed && findPromptBlockers(goal).length > 0)}
              onClick={() => void run()}
            >
              {streaming ? (
                '生成中…'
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
          </div>

          <div className="relative flex min-h-[8rem] flex-1 flex-col lg:min-h-0">
            {streaming && !result ? (
              <div
                className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-md border border-dashed border-border bg-muted/30"
                role="status"
              >
                <ThoughtLine working label={streamHint || '生成中'} doneLabel="生成完成" showTimer fontSize={14} />
                <button type="button" className={btnGhost} onClick={stopStreaming}>
                  停止
                </button>
              </div>
            ) : null}
            <textarea
              className={cn(field, 'min-h-[8rem] flex-1 resize-none py-2 lg:min-h-0')}
              value={result}
              onChange={(e) => setResult(e.target.value)}
              readOnly={streaming}
              data-swarm-target=""
              placeholder="生成结果将流式显示在这里，可直接编辑"
              aria-label="生成结果"
            />
          </div>
          {!streaming && result.trim() ? (
            <PromptDesignReview
              goal={goal}
              notes={notes}
              result={result}
              onRemember={(text) => setNotes((prev) => (prev.trim() ? `${prev.trim()}；${text}` : text))}
            />
          ) : null}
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
              onClick={() =>
                navigate('/prompt/optimize', { state: { source: result } })
              }
            >
              送到优化
            </button>
          </div>
          <GenerationSavePanel body={result} kind="design" source={goal} stamp={stamp} active={Boolean(result.trim()) && !streaming} />
        </section>
    </div>
  )
}
