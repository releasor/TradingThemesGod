import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'

import LatticeLoader from '@/components/react-bits/LatticeLoader/LatticeLoader'

import { fetchModelProviders } from '@/api/model-provider'
import { useToastContext } from '@/App'
import {
  dualTestPrompts,
  getOptimizeRun,
  iteratePromptStream,
  listOptimizeRuns,
  optimizePromptStream,
  StreamAbortError,
  type OptimizeRunSummary,
  type StreamEvent,
} from '@/features/prompt-workbench/api/optimize'
import { createPromptItem } from '@/features/prompt-workbench/api/library'
import { PromptMarkdownPreview } from '@/features/prompt-workbench/components/PromptMarkdownPreview'
import {
  EXTRA_GOAL_CHIPS,
  ITERATE_CHIPS,
  OPTIMIZE_FRAMEWORKS,
  OPTIMIZE_SAMPLES,
  getFrameworkMeta,
  type FrameworkId,
} from '@/features/prompt-workbench/domain/frameworks'
import { lineDiff } from '@/features/prompt-workbench/domain/lineDiff'
import { usePromptModelSelection } from '@/features/prompt-workbench/stores/modelSelection'
import { useAuthStore } from '@/stores/auth'
import { cn } from '@/lib/utils'
import { btnGhost, btnPrimary, field, segment, segmentItem } from '@/features/prompt-workbench/ui'

type LastAction =
  | { kind: 'optimize' }
  | { kind: 'iterate'; instruction: string }

type VersionEntry = { text: string; label: string }

type CompareMode = 'off' | 'prev' | 'source'

function countChars(text: string) {
  return [...text].length
}

export function OptimizePage() {
  const toast = useToastContext()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const token = useAuthStore((s) => s.token)
  const providerId = usePromptModelSelection((s) => s.providerId)

  const { data: providers = [] } = useQuery({
    queryKey: ['model-providers'],
    queryFn: fetchModelProviders,
    enabled: Boolean(token),
  })
  const hasModel = providers.some((p) => p.enabled)

  function ensureReady(): boolean {
    if (!token) {
      toast.warning('请先登录并配置模型后再优化')
      const from = `${location.pathname}${location.search}`
      navigate(`/login?from=${encodeURIComponent(from)}`)
      return false
    }
    if (!hasModel) {
      toast.warning('请先配置可用模型')
      navigate('/settings/models?from=prompt')
      return false
    }
    return true
  }

  const [source, setSource] = useState('')
  const [mode, setMode] = useState<'smart' | 'framework'>('smart')
  const [framework, setFramework] = useState<FrameworkId>('CRISPE')
  const [extraGoal, setExtraGoal] = useState('')
  const [result, setResult] = useState('')
  const [runId, setRunId] = useState<number | null>(null)
  const [versions, setVersions] = useState<VersionEntry[]>([])
  const [versionIndex, setVersionIndex] = useState(0)
  const [instruction, setInstruction] = useState('')
  const [loading, setLoading] = useState(false)
  const [streaming, setStreaming] = useState(false)
  const [streamHint, setStreamHint] = useState<string | null>(null)
  const [prepText, setPrepText] = useState('')
  const [answerStarted, setAnswerStarted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastAction, setLastAction] = useState<LastAction | null>(null)
  const [compareMode, setCompareMode] = useState<CompareMode>('off')
  const [testMessage, setTestMessage] = useState('')
  const [testLoading, setTestLoading] = useState(false)
  const [testOutputs, setTestOutputs] = useState<{ a: string; b: string } | null>(null)
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit')
  const [showHistory, setShowHistory] = useState(false)
  const [historyRuns, setHistoryRuns] = useState<OptimizeRunSummary[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const streamBufRef = useRef('')
  const streamRafRef = useRef<number | null>(null)
  const streamFirstDeltaRef = useRef(true)
  const answerStartedRef = useRef(false)
  const prepRef = useRef('')
  const prepRafRef = useRef<number | null>(null)
  const prepBoxRef = useRef<HTMLPreElement | null>(null)

  function resetStreamUi() {
    if (streamRafRef.current != null) {
      cancelAnimationFrame(streamRafRef.current)
      streamRafRef.current = null
    }
    if (prepRafRef.current != null) {
      cancelAnimationFrame(prepRafRef.current)
      prepRafRef.current = null
    }
    streamBufRef.current = ''
    streamFirstDeltaRef.current = true
    answerStartedRef.current = false
    prepRef.current = ''
    setPrepText('')
    setAnswerStarted(false)
    setStreamHint(null)
  }

  function schedulePrepPaint() {
    if (prepRafRef.current != null) return
    prepRafRef.current = requestAnimationFrame(() => {
      prepRafRef.current = null
      setPrepText(prepRef.current)
    })
  }

  function beginAnswer(text: string) {
    if (prepRafRef.current != null) {
      cancelAnimationFrame(prepRafRef.current)
      prepRafRef.current = null
    }
    prepRef.current = ''
    answerStartedRef.current = true
    streamFirstDeltaRef.current = false
    flushSync(() => {
      setPrepText('')
      setStreamHint(null)
      setAnswerStarted(true)
      setResult((prev) => prev + text)
    })
  }

  function handleStreamEvent(event: StreamEvent) {
    if (event.type === 'start') {
      setStreamHint('已连接后端，正在请求模型…')
      return
    }
    if (event.type === 'status') {
      if (answerStartedRef.current) return
      setStreamHint(event.message)
      return
    }
    if (event.type === 'thinking') {
      if (answerStartedRef.current) return
      prepRef.current += event.text
      schedulePrepPaint()
      return
    }
    if (event.type === 'delta') {
      if (!answerStartedRef.current) {
        beginAnswer(event.text)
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
      answerStartedRef.current = true
      prepRef.current = ''
      setPrepText('')
      setAnswerStarted(true)
      setStreamHint(null)
      setResult(event.result || pending)
      if (event.run_id != null) setRunId(event.run_id)
      return
    }
    if (event.type === 'persisted') {
      setRunId(event.run_id)
    }
  }

  const frameworkMeta = getFrameworkMeta(framework)

  useEffect(() => {
    const fromState = (location.state as { source?: string } | null)?.source
    if (fromState) setSource(fromState)
  }, [location.state])

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  useEffect(() => {
    const box = prepBoxRef.current
    if (!box) return
    box.scrollTop = box.scrollHeight
  }, [prepText])

  function appendChip(value: string) {
    setExtraGoal((prev) => {
      if (!prev.trim()) return value
      if (prev.includes(value)) return prev
      return `${prev}；${value}`
    })
  }

  function stopStreaming() {
    abortRef.current?.abort()
  }

  function updateResult(text: string) {
    setResult(text)
    setVersions((prev) => {
      if (prev.length === 0) return prev
      const next = [...prev]
      const cur = next[versionIndex]
      if (!cur) return prev
      next[versionIndex] = { ...cur, text }
      return next
    })
  }

  async function runOptimize() {
    if (!ensureReady()) return
    if (!source.trim()) {
      toast.warning('请先填写原始 Prompt')
      return
    }
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    setLoading(true)
    setStreaming(true)
    setError(null)
    setLastAction({ kind: 'optimize' })
    setResult('')
    setCompareMode('off')
    setTestOutputs(null)
    resetStreamUi()
    setStreamHint('正在连接后端并请求模型…')
    try {
      const res = await optimizePromptStream(
        {
          source,
          mode,
          framework: mode === 'framework' ? framework : null,
          extra_goal: extraGoal || null,
          provider_id: providerId,
          persist: true,
        },
        handleStreamEvent,
        ac.signal
      )
      if (!res.result.trim()) {
        const message = '模型未返回任何内容，请检查模型渠道或更换模型后重试'
        setError(message)
        toast.error(message)
        return
      }
      setResult(res.result)
      if (res.run_id != null) setRunId(res.run_id)
      setVersions([{ text: res.result, label: '初稿' }])
      setVersionIndex(0)
      toast.success('优化完成')
    } catch (err) {
      if (err instanceof StreamAbortError) {
        if (err.reason === 'cancel') {
          toast.warning('已停止生成')
          return
        }
        setError(err.message)
        toast.error(err.message)
        return
      }
      if ((err as Error).name === 'AbortError') return
      const message = err instanceof Error ? err.message : '优化失败'
      setError(message)
      toast.error(message)
    } finally {
      if (abortRef.current === ac) {
        resetStreamUi()
        setLoading(false)
        setStreaming(false)
      }
    }
  }

  async function runIterate(forcedInstruction?: string) {
    const text = (forcedInstruction ?? instruction).trim()
    if (!ensureReady()) return
    if (!result.trim() || !text) return
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    setLoading(true)
    setStreaming(true)
    setError(null)
    setLastAction({ kind: 'iterate', instruction: text })
    const base = result
    setResult('')
    setCompareMode('off')
    resetStreamUi()
    setStreamHint('正在连接后端并请求模型…')
    try {
      const res = await iteratePromptStream(
        {
          run_id: runId,
          current: base,
          instruction: text,
          provider_id: providerId,
        },
        handleStreamEvent,
        ac.signal
      )
      setResult(res.result)
      if (res.run_id != null) setRunId(res.run_id)
      setVersions((v) => {
        const next = [...v, { text: res.result, label: text.slice(0, 24) }]
        setVersionIndex(next.length - 1)
        return next
      })
      setInstruction('')
      toast.success('已迭代')
    } catch (err) {
      if (err instanceof StreamAbortError) {
        setResult(base)
        if (err.reason === 'cancel') {
          toast.warning('已停止生成')
          return
        }
        setError(err.message)
        toast.error(err.message)
        return
      }
      if ((err as Error).name === 'AbortError') return
      setResult(base)
      const message = err instanceof Error ? err.message : '迭代失败'
      setError(message)
      toast.error(message)
    } finally {
      if (abortRef.current === ac) {
        resetStreamUi()
        setLoading(false)
        setStreaming(false)
      }
    }
  }

    function retryLast() {
    if (!lastAction) return
    if (lastAction.kind === 'optimize') void runOptimize()
    else void runIterate(lastAction.instruction)
  }

  function useResultAsSource() {
    if (!result.trim()) return
    setSource(result)
    toast.success('已将结果填入原文，可继续优化')
  }

  function selectVersion(index: number) {
    setVersionIndex(index)
    setResult(versions[index]?.text ?? '')
    setCompareMode('off')
  }

  const compareDiff =
    compareMode === 'prev' && versionIndex > 0
      ? lineDiff(versions[versionIndex - 1]?.text ?? '', versions[versionIndex]?.text ?? result)
      : compareMode === 'source'
        ? lineDiff(source, result)
        : null

  async function saveToLibrary() {
    if (!ensureReady()) return
    if (!result.trim()) return
    try {
      await createPromptItem({
        title: `优化 ${new Date().toLocaleString()}`,
        body: result,
      })
      await queryClient.invalidateQueries({ queryKey: ['prompt-items'] })
      toast.success('已存入库（仍可继续优化）')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '存库失败')
    }
  }

  async function copyResult() {
    try {
      await navigator.clipboard.writeText(result)
      toast.success('已复制')
    } catch {
      toast.error('复制失败')
    }
  }

  async function loadHistory() {
    if (!ensureReady()) return
    setHistoryLoading(true)
    try {
      const rows = await listOptimizeRuns(20)
      setHistoryRuns(rows)
      setShowHistory(true)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '加载历史失败')
    } finally {
      setHistoryLoading(false)
    }
  }

  async function applyHistoryRun(id: number) {
    try {
      const detail = await getOptimizeRun(id)
      const versionEntries: VersionEntry[] = (detail.versions ?? []).map((v, i) => {
        if (typeof v === 'string') {
          return { text: v, label: i === 0 ? '初始优化' : `版本 ${i + 1}` }
        }
        return {
          text: v.result ?? detail.result,
          label: v.instruction?.trim() || (i === 0 ? '初始优化' : `版本 ${i + 1}`),
        }
      })
      if (versionEntries.length === 0) {
        versionEntries.push({ text: detail.result, label: '初始优化' })
      }
      setSource(detail.source)
      setResult(detail.result)
      setRunId(detail.id)
      setMode(detail.mode === 'framework' ? 'framework' : 'smart')
      if (detail.framework) {
        setFramework(detail.framework as FrameworkId)
      }
      setExtraGoal(detail.extra_goal ?? '')
      setVersions(versionEntries)
      setVersionIndex(versionEntries.length - 1)
      setCompareMode('off')
      setError(null)
      setTestOutputs(null)
      setViewMode('edit')
      toast.success('已载入历史运行')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '载入失败')
    }
  }

  async function runDualTest() {
    if (!ensureReady()) return
    if (!source.trim() || !result.trim() || !testMessage.trim()) {
      toast.warning('需要原文、优化结果和测试用户消息')
      return
    }
    setTestLoading(true)
    setTestOutputs(null)
    try {
      const res = await dualTestPrompts({
        prompt_a: source,
        prompt_b: result,
        user_message: testMessage,
        provider_id: providerId,
      })
      setTestOutputs({ a: res.output_a, b: res.output_b })
      toast.success('双测完成')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '双测失败')
    } finally {
      setTestLoading(false)
    }
  }

  return (
    <div
      className="grid h-full min-h-0 content-start gap-5 overflow-y-auto min-[1100px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_280px] min-[1100px]:grid-rows-[auto_minmax(0,1fr)] min-[1100px]:content-stretch min-[1100px]:gap-0 min-[1100px]:overflow-hidden"
      data-testid="prompt-optimize-page"
    >
      <div className="order-1 mx-auto w-full max-w-[760px] px-5 pt-8 min-[1100px]:order-none min-[1100px]:col-start-3 min-[1100px]:row-start-1 min-[1100px]:max-w-none min-[1100px]:overflow-y-auto min-[1100px]:px-4 min-[1100px]:pt-6">
        {!token ? (
          <div className="mb-6 min-[1100px]:mb-4">
            <p className="text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">Prompt</p>
            <p className="mt-1 text-[32px] font-semibold leading-none tracking-[-0.03em] min-[1100px]:text-[22px]">
              更好的 Prompt
            </p>
          </div>
        ) : null}
        <div className="min-w-0">
          <h2 className="text-[28px] font-semibold leading-tight tracking-[-0.022em] min-[1100px]:text-[22px]">优化 Prompt</h2>
          <p className="mt-1 text-[15px] text-[#6e6e73] dark:text-[#a1a1a6]">
            默认把原意说清楚；需要特定结构时再选下面的方式
          </p>
        </div>
        {!token ? (
          <p className="text-sm text-amber-600 dark:text-amber-400">
            优化前提示登录并配置模型。请先{' '}
            <Link
              to={`/login?from=${encodeURIComponent(`${location.pathname}${location.search}`)}`}
              className="underline underline-offset-2"
            >
              登录
            </Link>
          </p>
        ) : !hasModel ? (
          <p className="text-sm text-amber-600 dark:text-amber-400">
            尚未配置模型，请先前往{' '}
            <Link to="/settings/models?from=prompt" className="underline underline-offset-2">
              模型设置
            </Link>
          </p>
        ) : null}
      </div>

        <section className="order-3 mx-auto flex w-full max-w-[760px] min-h-[16rem] flex-col gap-3 px-5 min-[1100px]:order-none min-[1100px]:col-start-1 min-[1100px]:row-span-2 min-[1100px]:row-start-1 min-[1100px]:max-w-none min-[1100px]:min-h-0 min-[1100px]:overflow-hidden min-[1100px]:border-r min-[1100px]:border-black/10 min-[1100px]:p-6 dark:min-[1100px]:border-white/10">
          <div className="flex shrink-0 items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground">原始 Prompt</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {countChars(source)} 字
            </span>
          </div>
          <textarea
            className={cn(field, 'min-h-[8rem] flex-1 resize-none py-2')}
            value={source}
            onChange={(e) => setSource(e.target.value)}
            data-swarm-target=""
            aria-label="原始 Prompt"
            placeholder="粘贴或输入待优化的 Prompt…"
          />

          {!source.trim() ? (
            <div className="shrink-0 space-y-2 rounded-md border border-dashed border-border/80 p-3">
              <p className="text-xs text-muted-foreground">试试这些样例</p>
              <div className="flex flex-wrap gap-2">
                {OPTIMIZE_SAMPLES.map((sample) => (
                  <button
                    key={sample.title}
                    type="button"
                    className={btnGhost}
                    onClick={() => setSource(sample.body)}
                  >
                    {sample.title}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

        </section>

        <div className="order-2 mx-auto w-full max-w-[760px] space-y-4 px-5 min-[1100px]:order-none min-[1100px]:col-start-3 min-[1100px]:row-start-2 min-[1100px]:max-w-none min-[1100px]:overflow-y-auto min-[1100px]:px-4 min-[1100px]:pb-6">
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">优化方式</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="优化方式">
              <button
                type="button"
                className={cn(
                  'apple-press rounded-full px-3 py-1 text-[13px] transition-colors duration-200',
                  mode === 'smart'
                    ? 'bg-[#0071e3] text-white'
                    : 'bg-black/[0.05] text-[#1d1d1f] hover:bg-black/[0.08] dark:bg-white/10 dark:text-white dark:hover:bg-white/16'
                )}
                aria-pressed={mode === 'smart'}
                onClick={() => setMode('smart')}
              >
                说清楚
              </button>
              {OPTIMIZE_FRAMEWORKS.map((item) => {
                const selected = mode === 'framework' && framework === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={cn(
                      'apple-press rounded-full px-3 py-1 text-[13px] transition-colors duration-200',
                      selected
                        ? 'bg-[#0071e3] text-white'
                        : 'bg-black/[0.05] text-[#1d1d1f] hover:bg-black/[0.08] dark:bg-white/10 dark:text-white dark:hover:bg-white/16'
                    )}
                    aria-pressed={selected}
                    title={item.hint}
                    onClick={() => {
                      setMode('framework')
                      setFramework(item.id)
                    }}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {mode === 'smart'
                ? '保留原意，让表达更清楚、完整、好执行。需要特定变化时再加一句补充目标。'
                : frameworkMeta?.description}
            </p>
          </div>

          {mode === 'smart' ? (
            <div className="shrink-0 space-y-2" data-testid="extra-goal-field">
              <label className="block text-sm">
                <span className="mb-1.5 block text-muted-foreground">补充目标（可选）</span>
                <textarea
                  className={cn(field, 'min-h-[8.5rem] resize-y py-2 leading-6')}
                  rows={5}
                  data-swarm-target=""
                  aria-label="补充目标"
                  value={extraGoal}
                  onChange={(e) => setExtraGoal(e.target.value)}
                  placeholder="例如：更短、更正式"
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {EXTRA_GOAL_CHIPS.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    className="rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                    onClick={() => appendChip(chip.value)}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              className={cn(btnPrimary, 'flex-1')}
              disabled={loading}
              onClick={() => void runOptimize()}
            >
              {streaming && lastAction?.kind === 'optimize' ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  生成中…
                </span>
              ) : loading ? (
                '处理中…'
              ) : (
                '运行优化'
              )}
            </button>
            {streaming ? (
              <button
                type="button"
                className={btnGhost}
                data-testid="optimize-stop"
                onClick={stopStreaming}
              >
                停止
              </button>
            ) : null}
          </div>
        </div>

        <section className="order-4 mx-auto flex w-full max-w-[760px] min-h-[16rem] flex-col gap-3 px-5 pb-8 min-[1100px]:order-none min-[1100px]:col-start-2 min-[1100px]:row-span-2 min-[1100px]:row-start-1 min-[1100px]:max-w-none min-[1100px]:min-h-0 min-[1100px]:overflow-y-auto min-[1100px]:p-6">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-medium text-muted-foreground">优化结果</h3>
              <span
                className="text-xs text-muted-foreground tabular-nums"
                aria-live="polite"
              >
                {answerStarted ? `${countChars(result)} 字` : '正在读取模型'}
                {streaming && answerStarted ? ' · 流式输出中' : ''}
              </span>
            </div>
                        <div className="flex flex-wrap items-center gap-2">
              <div className={segment} role="group" aria-label="结果视图">
                <button
                  type="button"
                  className={segmentItem(viewMode === 'edit')}
                  aria-pressed={viewMode === 'edit'}
                  onClick={() => setViewMode('edit')}
                  data-testid="optimize-view-edit"
                >
                  编辑
                </button>
                <button
                  type="button"
                  className={segmentItem(viewMode === 'preview')}
                  aria-pressed={viewMode === 'preview'}
                  onClick={() => setViewMode('preview')}
                  data-testid="optimize-view-preview"
                >
                  预览
                </button>
              </div>
              <button
                type="button"
                className={btnGhost}
                disabled={historyLoading || streaming}
                onClick={() => {
                  if (showHistory) {
                    setShowHistory(false)
                  } else {
                    void loadHistory()
                  }
                }}
                data-testid="optimize-history-toggle"
              >
                {historyLoading ? '加载中…' : showHistory ? '收起历史' : '运行历史'}
              </button>
              <button
                type="button"
                className={btnGhost}
                disabled={!result || streaming}
                onClick={() => void copyResult()}
              >
                复制
              </button>
              <button
                type="button"
                className={btnGhost}
                disabled={!result || streaming}
                onClick={() => void saveToLibrary()}
              >
                存库
              </button>
              <button
                type="button"
                className={btnGhost}
                disabled={!result || streaming}
                onClick={useResultAsSource}
              >
                用作原文继续
              </button>
              {error ? (
                <button type="button" className={btnPrimary} disabled={loading} onClick={retryLast}>
                  重试
                </button>
              ) : null}
            </div>
          </div>

          {error ? (
            <p
              role="alert"
              className="shrink-0 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          ) : null}

          <div className="relative flex min-h-[8rem] flex-1 flex-col lg:min-h-0">
            {streaming && !answerStarted ? (
              <div
                data-testid="optimize-result-loading"
                className="absolute inset-0 z-10 flex flex-col gap-3 overflow-hidden rounded-md border border-dashed border-border bg-[#f5f5f7] p-4 dark:bg-[#1c1c1e]"
                role="status"
                aria-live="polite"
                aria-busy="true"
              >
                <LatticeLoader
                  status={error ? 'error' : 'working'}
                  label={streamHint || '生成中'}
                  doneLabel="完成"
                  errorLabel="失败"
                  pattern="orbit"
                  shape="round"
                  showTimer
                />
                <pre
                  ref={prepBoxRef}
                  className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words font-sans text-sm leading-6 text-muted-foreground"
                >
                  {prepText}
                </pre>
                <div className="flex shrink-0 items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground">思考结束后会清空这里，再开始流式显示优化结果</p>
                  <button type="button" className={btnGhost} onClick={stopStreaming}>
                    停止
                  </button>
                </div>
              </div>
            ) : null}
            {viewMode === 'preview' ? (
              <PromptMarkdownPreview
                text={result}
                className="min-h-[8rem] flex-1 lg:min-h-0"
                empty="优化后可在此预览结构"
              />
            ) : (
              <textarea
                className={cn(field, 'min-h-[8rem] flex-1 resize-none py-2 lg:min-h-0')}
                value={result}
                onChange={(e) => updateResult(e.target.value)}
                readOnly={streaming}
                data-swarm-target=""
                placeholder={streaming ? '' : '运行优化后，结果将在此流式显示并可编辑'}
                aria-label="优化结果"
              />
            )}
          </div>

          {showHistory ? (
            <div
              className="shrink-0 space-y-2 rounded-md border border-border bg-muted/20 p-3"
              data-testid="optimize-history-panel"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">最近运行</p>
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                  disabled={historyLoading}
                  onClick={() => void loadHistory()}
                >
                  刷新
                </button>
              </div>
              {historyRuns.length === 0 ? (
                <p className="text-xs text-muted-foreground">暂无历史记录</p>
              ) : (
                <ul className="max-h-40 space-y-1 overflow-y-auto">
                  {historyRuns.map((run) => (
                    <li key={run.id}>
                      <button
                        type="button"
                        className="flex w-full flex-col gap-0.5 rounded-md border border-transparent px-2 py-1.5 text-left text-xs hover:border-border hover:bg-accent"
                        onClick={() => void applyHistoryRun(run.id)}
                        disabled={streaming}
                      >
                        <span className="line-clamp-1 font-medium text-foreground">
                          {run.result.slice(0, 80) || run.source.slice(0, 80) || `运行 #${run.id}`}
                        </span>
                        <span className="text-muted-foreground">
                          {new Date(run.updated_at).toLocaleString()} · {run.mode}
                          {run.framework ? `/${run.framework}` : ''} · v{run.version_count}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          <div className="shrink-0 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {ITERATE_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  className="rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
                  disabled={!result || streaming}
                  onClick={() => void runIterate(chip.value)}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              className={cn(field, 'h-9 min-w-0 flex-1')}
              placeholder="迭代指令，例如：语气更正式"
              data-swarm-target=""
              aria-label="迭代指令"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              disabled={!result || streaming}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void runIterate()
                }
              }}
            />
            <button
              type="button"
              className={btnPrimary}
              disabled={loading || !instruction.trim() || !result.trim()}
              onClick={() => void runIterate()}
            >
              {streaming && lastAction?.kind === 'iterate' ? '迭代中…' : '迭代'}
            </button>
          </div>
          </div>

          {versions.length > 0 ? (
            <div className="min-h-0 shrink-0 space-y-2 border-t border-border pt-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">版本历史</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    disabled={!result}
                    onClick={() =>
                      setCompareMode((m) => (m === 'source' ? 'off' : 'source'))
                    }
                  >
                    {compareMode === 'source' ? '关闭原文对比' : '与原文对比'}
                  </button>
                  {versions.length > 1 ? (
                    <button
                      type="button"
                      className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
                      onClick={() =>
                        setCompareMode((m) => (m === 'prev' ? 'off' : 'prev'))
                      }
                      disabled={versionIndex === 0}
                    >
                      {compareMode === 'prev' ? '关闭版本对比' : '与上一版对比'}
                    </button>
                  ) : null}
                </div>
              </div>
              <ol className="flex max-h-24 list-none flex-wrap gap-2 overflow-y-auto">
                {versions.map((v, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      className={cn(
                        'rounded-md border px-2 py-1 text-left text-xs',
                        i === versionIndex
                          ? 'border-primary bg-primary/10 text-foreground'
                          : 'border-border text-muted-foreground hover:bg-accent hover:text-foreground'
                      )}
                      onClick={() => selectVersion(i)}
                      title={v.label}
                    >
                      v{i + 1} · {v.label}
                      {i === versions.length - 1 ? ' · 当前' : ''}
                    </button>
                  </li>
                ))}
              </ol>
              {compareDiff ? (
                <div
                  className="max-h-40 overflow-auto rounded-md border border-border bg-muted/20 p-2 font-mono text-xs leading-relaxed"
                  data-testid="version-diff"
                >
                  {compareDiff.map((line, idx) => (
                    <div
                      key={idx}
                      className={cn(
                        'whitespace-pre-wrap',
                        line.type === 'add' && 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
                        line.type === 'del' && 'bg-rose-500/15 text-rose-800 dark:text-rose-300 line-through'
                      )}
                    >
                      {line.type === 'add' ? '+ ' : line.type === 'del' ? '- ' : '  '}
                      {line.text || ' '}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {result.trim() && source.trim() ? (
            <details
              className="min-h-0 shrink-0 space-y-2 border-t border-border pt-3"
              data-testid="dual-test-panel"
            >
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                高级：用同一条消息测试优化前 / 后
              </summary>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  className={cn(field, 'h-9 min-w-0 flex-1')}
                  placeholder="测试用户消息"
                  data-swarm-target=""
                  aria-label="双测用户消息"
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  disabled={testLoading || streaming}
                />
                <button
                  type="button"
                  className={btnGhost}
                  disabled={testLoading || streaming || !testMessage.trim()}
                  onClick={() => void runDualTest()}
                >
                  {testLoading ? '双测中…' : '运行双测'}
                </button>
              </div>
              {testOutputs ? (
                <div className="grid max-h-48 gap-2 overflow-auto sm:grid-cols-2">
                  <div className="rounded-md border border-border p-2">
                    <p className="mb-1 text-xs text-muted-foreground">优化前输出</p>
                    <pre className="whitespace-pre-wrap text-xs leading-relaxed">
                      {testOutputs.a}
                    </pre>
                  </div>
                  <div className="rounded-md border border-border p-2">
                    <p className="mb-1 text-xs text-muted-foreground">优化后输出</p>
                    <pre className="whitespace-pre-wrap text-xs leading-relaxed">
                      {testOutputs.b}
                    </pre>
                  </div>
                </div>
              ) : null}
            </details>
          ) : null}

        </section>
    </div>
  )
}
