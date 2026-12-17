import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useToastContext } from '@/App'
import ThoughtLine from '@/components/react-bits/ThoughtLine/ThoughtLine'
import { FieldGlideSelect } from '@/components/react-bits/GlideSelect/FieldGlideSelect'
import {
  iteratePromptStream,
  StreamAbortError,
  videoPromptStream,
  type StreamEvent,
} from '@/modules/prompt-tools/api/optimize'
import { GenerationSavePanel } from '@/modules/prompt-tools/components/GenerationSavePanel'
import { readFlowTarget } from '@/modules/prompt-tools/flowTarget'
import { usePromptModelSelection } from '@/modules/prompt-tools/stores/modelSelection'
import {
  VIDEO_ASPECTS,
  VIDEO_MODELS,
  resolutionLabel,
  videoModelSpec,
  type VideoAspect,
  type VideoModelId,
  type VideoResolution,
} from '@/modules/prompt-tools/domain/videoModels'
import {
  MAX_REFERENCE_IMAGES,
  referenceImageDataUrl,
} from '@/modules/prompt-tools/domain/referenceImage'
import { cn } from '@/lib/utils'
import { btnGhost, btnPrimary, field } from '@/modules/prompt-tools/ui'

const REVISE_CHIPS = [
  { id: 'lens', label: '补镜头', value: '在【生成提示词】里补一个镜头。每个镜头只保留一种运镜，不要写单镜秒数。同步改【导演单】里的镜头号。' },
  { id: 'light', label: '收紧光线', value: '只改两段里的光线：写成色温、主光方向和人物自然光，去掉舞台灯。' },
  { id: 'cast', label: '锁人物', value: '在【导演单】锁定每个人的两到三个稳定特征，并让【生成提示词】原样复用，写明后续不得改造型。' },
  { id: 'clean', label: '去掉字幕', value: '两段都写明画面中不出现字幕、水印和界面，且不要背景音乐。' },
] as const

export function VideoPage() {
  const toast = useToastContext()
  const providerId = usePromptModelSelection((s) => s.providerId)
  const [source, setSource] = useState('')
  const [notes, setNotes] = useState('')
  const [images, setImages] = useState<{ id: string; name: string; url: string }[]>([])
  const [model, setModel] = useState<VideoModelId>('seedance-2.5')
  const [aspect, setAspect] = useState<VideoAspect>('16:9')
  const [resolution, setResolution] = useState<VideoResolution>('720p')
  const [duration, setDuration] = useState('15')
  const spec = videoModelSpec(model)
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

  function parsedDuration() {
    const value = Number(duration)
    if (!Number.isFinite(value)) return null
    return Math.round(value)
  }

  async function addImages(list: File[]) {
    if (!list.length) return
    const room = MAX_REFERENCE_IMAGES - images.length
    if (room <= 0) {
      toast.warning(`参考图最多 ${MAX_REFERENCE_IMAGES} 张`)
      return
    }
    const next = [...images]
    for (const file of list.slice(0, room)) {
      try {
        const url = await referenceImageDataUrl(file)
        next.push({ id: `${file.name}-${file.size}-${next.length}`, name: file.name, url })
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '无法读取图片')
      }
    }
    if (list.length > room) toast.warning(`参考图最多 ${MAX_REFERENCE_IMAGES} 张`)
    setImages(next)
  }

  async function run() {
    const seconds = parsedDuration()
    const scene = source.trim()
    if (!scene && images.length === 0) {
      toast.warning('请先写下剧情或已有提示词')
      return
    }
    if (seconds == null || seconds < spec.minSeconds || seconds > spec.maxSeconds) {
      toast.warning(`时长请填 ${spec.minSeconds} 到 ${spec.maxSeconds} 秒`)
      return
    }
    if (!spec.resolutions.includes(resolution)) {
      toast.warning(`${spec.label} 不支持 ${resolutionLabel(resolution)}`)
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
      const res = await videoPromptStream(
        {
          source: scene || '请根据参考图整理成分镜。用户没有另写剧情。',
          model,
          aspect,
          resolution,
          duration_seconds: seconds,
          notes: notes || undefined,
          images: images.length ? images.map((item) => item.url) : undefined,
          provider_id: providerId,
          flow_id: readFlowTarget()?.flowId ?? null,
          use_flow_context: true,
        },
        handleStreamEvent,
        ac.signal
      )
      setResult(res.result)
      setStamp((value) => value + 1)
      toast.success('视频提示词已生成')
    } catch (err) {
      if (err instanceof StreamAbortError) {
        if (err.reason === 'cancel') {
          toast.warning('已停止生成')
          return
        }
        toast.error(err.message)
        return
      }
      toast.error(err instanceof Error ? err.message : '生成失败')
    } finally {
      if (abortRef.current === ac) {
        resetStreamUi()
        setLoading(false)
        setStreaming(false)
      }
    }
  }

  async function revise(instruction: string) {
    if (!result.trim() || streaming) return
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    const current = result
    setLoading(true)
    setStreaming(true)
    setResult('')
    resetStreamUi()
    try {
      const res = await iteratePromptStream(
        { current, instruction, provider_id: providerId },
        handleStreamEvent,
        ac.signal
      )
      setResult(res.result)
      setStamp((value) => value + 1)
    } catch (err) {
      if (!(err instanceof StreamAbortError)) {
        toast.error(err instanceof Error ? err.message : '修改失败')
      }
      setResult(current)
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
      data-testid="prompt-video-page"
    >
      <aside className="mx-auto flex w-full max-w-[760px] flex-col gap-4 px-5 py-8 min-[1100px]:w-[320px] min-[1100px]:max-w-none min-[1100px]:shrink-0 min-[1100px]:overflow-y-auto min-[1100px]:px-4 min-[1100px]:py-6">
        <div>
          <h2 className="text-[28px] font-semibold leading-tight tracking-[-0.022em] min-[1100px]:text-[22px]">
            视频提示词
          </h2>
          <p className="mt-1 text-[15px] text-muted-foreground">
            先写导演单，再写成可交给模型的镜头序列。
          </p>
        </div>
        <label className="flex flex-col text-sm">
          <span className="mb-1.5 text-muted-foreground">目标模型</span>
          <FieldGlideSelect
            ariaLabel="目标模型"
            value={model}
            onChange={(next) => {
              const picked = next as VideoModelId
              const nextSpec = videoModelSpec(picked)
              setModel(picked)
              if (!nextSpec.resolutions.includes(resolution)) {
                setResolution(nextSpec.defaultResolution)
              }
              const seconds = parsedDuration()
              if (seconds != null && seconds > nextSpec.maxSeconds) {
                setDuration(String(nextSpec.maxSeconds))
              }
              if (seconds != null && seconds < nextSpec.minSeconds) {
                setDuration(String(nextSpec.minSeconds))
              }
            }}
            options={VIDEO_MODELS.map((item) => ({ value: item.id, label: item.label }))}
          />
        </label>
        <label className="flex flex-col text-sm">
          <span className="mb-1.5 text-muted-foreground">剧情或已有提示词</span>
          <textarea
            className={cn(field, 'min-h-[8rem] resize-none py-2')}
            value={source}
            onChange={(event) => setSource(event.target.value)}
            placeholder="谁在什么地方做什么。可以贴一段很粗的草稿。"
            data-swarm-target=""
            aria-label="剧情或已有提示词"
          />
        </label>
        <div className="flex flex-col gap-2 text-sm">
          <span className="text-muted-foreground">参考图（可选，最多 {MAX_REFERENCE_IMAGES} 张）</span>
          <input
            className={cn(field, 'h-11 py-2')}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            aria-label="参考图"
            disabled={loading}
            onChange={(event) => {
              const picked = Array.from(event.target.files ?? [])
              event.target.value = ''
              void addImages(picked)
            }}
          />
          {images.length > 0 ? (
            <>
            <ul className="flex flex-wrap gap-2">
              {images.map((item) => (
                <li key={item.id} className="relative">
                  <img
                    src={item.url}
                    alt={item.name || '参考图'}
                    className="h-16 w-16 rounded-md border border-border bg-muted object-cover"
                  />
                  <button
                    type="button"
                    className="absolute right-0.5 top-0.5 rounded bg-black/70 px-1 text-[10px] text-white"
                    aria-label={`移除${item.name || '参考图'}`}
                    onClick={() => setImages((prev) => prev.filter((image) => image.id !== item.id))}
                  >
                    移除
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">已选 {images.length} 张。点生成时才会连同剧情发给模型。</p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">用来锁定人物、服装、场景和光线。需要当前模型能看图。</p>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <label className="text-sm">
            <span className="mb-1.5 block text-muted-foreground">画幅</span>
            <FieldGlideSelect
              ariaLabel="画幅"
              size="md"
              value={aspect}
              onChange={(next) => setAspect(next as VideoAspect)}
              options={VIDEO_ASPECTS.map((item) => ({ value: item, label: item }))}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1.5 block text-muted-foreground">分辨率</span>
            <FieldGlideSelect
              ariaLabel="分辨率"
              size="md"
              value={resolution}
              onChange={(next) => setResolution(next as VideoResolution)}
              options={spec.resolutions.map((item) => ({ value: item, label: resolutionLabel(item) }))}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1.5 block text-muted-foreground">时长（秒）</span>
            <input
              className={cn(field, 'h-11')}
              value={duration}
              onChange={(event) => setDuration(event.target.value)}
              inputMode="numeric"
              aria-label="时长"
            />
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          {spec.fps == null
            ? `${spec.label} 的帧率由模型决定，这里不单独设置。时长 ${spec.minSeconds} 到 ${spec.maxSeconds} 秒。`
            : `${spec.label} 输出 ${spec.fps} fps，不能单独改。时长 ${spec.minSeconds} 到 ${spec.maxSeconds} 秒。`}
        </p>
        <label className="flex flex-col text-sm">
          <span className="mb-1.5 text-muted-foreground">人物和限制（可选）</span>
          <textarea
            className={cn(field, 'min-h-[4rem] resize-none py-2')}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="人名、服装、不能出现的东西"
            data-swarm-target=""
            aria-label="人物和限制"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={cn(btnPrimary, 'min-w-[8rem]')} disabled={loading} onClick={() => void run()}>
            {streaming ? (
              '生成中…'
            ) : (
              '生成分镜提示词'
            )}
          </button>
          {streaming ? (
            <button type="button" className={btnGhost} onClick={stopStreaming}>
              停止
            </button>
          ) : null}
        </div>
      </aside>
      <section className="mx-auto flex w-full max-w-[760px] min-h-[16rem] flex-col gap-3 px-5 pb-8 min-[1100px]:max-w-none min-[1100px]:min-h-0 min-[1100px]:flex-1 min-[1100px]:overflow-hidden min-[1100px]:p-6">
        <h3 className="text-sm font-medium text-muted-foreground">
          分镜提示词
          {streaming ? <span className="ml-2 text-xs font-normal">{streamHint || '流式输出中'}</span> : null}
        </h3>
        <div className="relative flex min-h-[8rem] flex-1 flex-col lg:min-h-0">
          {streaming && !result ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-md border border-dashed border-border bg-muted/30" role="status">
              <ThoughtLine working label={streamHint || '生成中'} doneLabel="生成完成" showTimer fontSize={14} />
            </div>
          ) : null}
          <textarea
            className={cn(field, 'min-h-[12rem] flex-1 resize-none py-2 lg:min-h-0')}
            value={result}
            onChange={(event) => setResult(event.target.value)}
            readOnly={streaming}
            placeholder="生成后分成【导演单】和【生成提示词】两段，可直接改，再整段存入库或流程。"
            data-swarm-target=""
            aria-label="分镜提示词"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {REVISE_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              className={btnGhost}
              disabled={!result.trim() || streaming}
              onClick={() => void revise(chip.value)}
            >
              {chip.label}
            </button>
          ))}
          <button
            type="button"
            className={btnGhost}
            disabled={!result.trim() || streaming}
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
        </div>
        <GenerationSavePanel
          body={result}
          kind="design"
          source={source}
          stamp={stamp}
          active={Boolean(result.trim()) && !streaming}
        />
      </section>
    </div>
  )
}
