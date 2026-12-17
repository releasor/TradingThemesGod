import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { CircleCheck, History, Library, Plus, Search, Trash2 } from 'lucide-react'

import { useToastContext } from '@/App'
import {
  createChatSession,
  deleteChatSession,
  listChatMessages,
  listChatSessions,
  sendChatMessageStream,
  updateChatSession,
  type ChatMessage,
  type ChatSession,
} from '@/modules/prompt-tools/api/chat'
import { StreamAbortError, type StreamEvent } from '@/modules/prompt-tools/api/optimize'
import ThoughtLine from '@/components/react-bits/ThoughtLine/ThoughtLine'
import TextType from '@/components/react-bits/TextType/TextType'
import { listPromptItems as fetchLibrary } from '@/modules/prompt-tools/api/library'
import { GenerationSavePanel } from '@/modules/prompt-tools/components/GenerationSavePanel'
import { VariableFillDialog } from '@/modules/prompt-tools/components/VariableFillDialog'
import {
  completeGeneratedPrompt,
  CONFIRM_GENERATE_MESSAGE,
  displayChatText,
} from '@/modules/prompt-tools/domain/chatPrompt'
import { extractVariables } from '@/modules/prompt-tools/domain/variables'
import { usePromptModelSelection } from '@/modules/prompt-tools/stores/modelSelection'
import { useAuthStore } from '@/stores/auth'
import { cn } from '@/lib/utils'
import { field } from '@/modules/prompt-tools/ui'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import PromptBar from '@/components/react-bits/PromptBar/PromptBar'
import { useListTheme } from '@/components/react-bits/AnimatedList/useListTheme'

type SessionGroup = 'today' | 'yesterday' | 'older'

const SESSION_GROUPS: { id: SessionGroup; label: string }[] = [
  { id: 'today', label: '今天' },
  { id: 'yesterday', label: '昨天' },
  { id: 'older', label: '更早' },
]

function UserTurn({ children }: { children: string }) {
  return (
    <div className="rounded-2xl bg-[#f2f2f7] px-4 py-3 text-[14px] leading-[22px] whitespace-pre-wrap text-[#1d1d1f] dark:bg-[#2a2a2e] dark:text-[#f5f5f5]">
      {children}
    </div>
  )
}

function AssistantTurn({ children }: { children: string }) {
  return (
    <div className="px-1 text-[14px] leading-7 whitespace-pre-wrap text-[#1d1d1f] dark:text-[#e8e8e8]">
      {children}
    </div>
  )
}

function sessionGroup(iso: string): SessionGroup {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'older'
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const day = new Date(date)
  day.setHours(0, 0, 0, 0)
  const diff = (start.getTime() - day.getTime()) / 86_400_000
  if (diff <= 0) return 'today'
  if (diff < 2) return 'yesterday'
  return 'older'
}

function SessionGroups({
  sessions,
  query,
  activeId,
  onOpen,
  onDelete,
}: {
  sessions: ChatSession[]
  query: string
  activeId: number | null
  onOpen: (id: number) => void
  onDelete: (id: number) => void
}) {
  const needle = query.trim().toLowerCase()
  const visible = sessions
    .filter((session) => !needle || session.title.toLowerCase().includes(needle))
    .slice()
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
  const grouped = SESSION_GROUPS.map((group) => ({
    ...group,
    items: visible.filter((session) => sessionGroup(session.updated_at || session.created_at) === group.id),
  })).filter((group) => group.items.length > 0)

  if (!visible.length) {
    return (
      <p className="px-2 py-6 text-center text-[13px] text-muted-foreground">
        {sessions.length ? '没有匹配的会话' : '还没有会话'}
      </p>
    )
  }

  return (
    <div className="max-h-80 overflow-y-auto">
      {grouped.map((group) => (
        <section key={group.id} className="mb-2">
          <p className="px-2 pb-1 pt-2 text-[13px] text-muted-foreground">{group.label}</p>
          <ul>
            {group.items.map((session) => {
              const active = session.id === activeId
              return (
                <li key={session.id}>
                  <div
                    className={cn(
                      'group flex items-center gap-2 rounded-md px-2 py-1.5',
                      active
                        ? 'bg-black/[0.06] dark:bg-white/[0.08]'
                        : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                    )}
                  >
                    <CircleCheck className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate text-left text-[13px]"
                      onClick={() => onOpen(session.id)}
                    >
                      {session.title}
                    </button>
                    <button
                      type="button"
                      className={cn(
                        'grid h-6 w-6 shrink-0 place-items-center rounded text-muted-foreground hover:bg-black/[0.06] focus-visible:opacity-100 dark:hover:bg-white/10 [@media(hover:none)]:opacity-100',
                        active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      )}
                      aria-label="删除会话"
                      onClick={() => onDelete(session.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

function LibraryInsertList({
  items,
  query,
  onPick,
}: {
  items: { id: number; title: string; body: string }[]
  query: string
  onPick: (body: string) => void
}) {
  const needle = query.trim().toLowerCase()
  const visible = items.filter((item) => !needle || item.title.toLowerCase().includes(needle))

  if (!visible.length) {
    return (
      <p className="px-2 py-6 text-center text-[13px] text-muted-foreground">
        {items.length ? '没有匹配的 Prompt' : '库里还没有 Prompt'}
      </p>
    )
  }

  return (
    <ul className="max-h-80 overflow-y-auto">
      {visible.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className="block w-full truncate rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
            onClick={() => onPick(item.body)}
          >
            {item.title}
          </button>
        </li>
      ))}
    </ul>
  )
}

export function ChatPage() {
  const toast = useToastContext()
  const token = useAuthStore((s) => s.token)
  const queryClient = useQueryClient()
  const providerId = usePromptModelSelection((s) => s.providerId)
  const [params, setParams] = useSearchParams()
  const sessionId = Number(params.get('session') || 0) || null
  const [incoming, setIncoming] = useState<{ id: number; text: string } | null>(null)
  const insertSeq = useRef(0)
  const [insertBody, setInsertBody] = useState<string | null>(null)
  const listTheme = useListTheme()
  const dark = listTheme === 'dark'
  const [showLibrary, setShowLibrary] = useState(false)
  const [libraryQuery, setLibraryQuery] = useState('')
  const [sessionQuery, setSessionQuery] = useState('')
  const [sessionsOpen, setSessionsOpen] = useState(false)
  const threadRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const streamBufRef = useRef('')
  const streamRafRef = useRef<number | null>(null)
  const answerStartedRef = useRef(false)
  const assistantRef = useRef('')
  const prepRef = useRef('')
  const prepRafRef = useRef<number | null>(null)
  const [pendingUser, setPendingUser] = useState<string | null>(null)
  const [assistantText, setAssistantText] = useState('')
  const [prepText, setPrepText] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [answerStarted, setAnswerStarted] = useState(false)
  const [streamHint, setStreamHint] = useState<string | null>(null)
  const [saveStamp, setSaveStamp] = useState(0)

  useEffect(() => {
    abortRef.current?.abort()
    setPendingUser(null)
    setAssistantText('')
    setPrepText('')
    setStreaming(false)
    setAnswerStarted(false)
    setStreamHint(null)
    answerStartedRef.current = false
    assistantRef.current = ''
    streamBufRef.current = ''
    prepRef.current = ''
  }, [sessionId])

  const { data: sessionData = [] } = useQuery({
    queryKey: ['prompt-chat-sessions'],
    queryFn: listChatSessions,
    enabled: Boolean(token),
  })
  const sessions = Array.isArray(sessionData) ? sessionData : []

  const { data: messageData = [], isLoading: loadingMessages } = useQuery({
    queryKey: ['prompt-chat-messages', sessionId],
    queryFn: () => listChatMessages(sessionId!),
    enabled: sessionId != null && Boolean(token),
  })
  const messages = Array.isArray(messageData) ? messageData : []

  useEffect(() => {
    const el = threadRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [messages, pendingUser, assistantText, prepText, streaming, answerStarted])

  const { data: library = [] } = useQuery({
    queryKey: ['prompt-items'],
    queryFn: () => fetchLibrary(),
    enabled: showLibrary && Boolean(token),
  })

  useEffect(() => {
    if (sessionId == null && sessions[0]) {
      setParams({ session: String(sessions[0].id) })
    }
  }, [sessionId, sessions, setParams])

  function pushDraft(text: string) {
    insertSeq.current += 1
    setIncoming({ id: insertSeq.current, text })
  }

  function resetStreamPaint() {
    if (streamRafRef.current != null) {
      cancelAnimationFrame(streamRafRef.current)
      streamRafRef.current = null
    }
    if (prepRafRef.current != null) {
      cancelAnimationFrame(prepRafRef.current)
      prepRafRef.current = null
    }
    streamBufRef.current = ''
    prepRef.current = ''
  }

  function handleStreamEvent(event: StreamEvent) {
    if (event.type === 'start') {
      setStreamHint('已连接后端，正在请求模型…')
      return
    }
    if (event.type === 'status') {
      if (!answerStartedRef.current) setStreamHint(event.message)
      return
    }
    if (event.type === 'thinking') {
      if (answerStartedRef.current) return
      prepRef.current += event.text
      if (prepRafRef.current == null) {
        prepRafRef.current = requestAnimationFrame(() => {
          prepRafRef.current = null
          setPrepText(prepRef.current)
        })
      }
      return
    }
    if (event.type === 'delta') {
      if (!answerStartedRef.current) {
        answerStartedRef.current = true
        assistantRef.current = event.text
        flushSync(() => {
          setPrepText('')
          setStreamHint(null)
          setAnswerStarted(true)
          setAssistantText(event.text)
        })
        return
      }
      streamBufRef.current += event.text
      if (streamRafRef.current == null) {
        streamRafRef.current = requestAnimationFrame(() => {
          const chunk = streamBufRef.current
          streamBufRef.current = ''
          streamRafRef.current = null
          if (chunk) {
            assistantRef.current += chunk
            setAssistantText(assistantRef.current)
          }
        })
      }
      return
    }
    if (event.type === 'done') {
      if (streamRafRef.current != null) {
        cancelAnimationFrame(streamRafRef.current)
        streamRafRef.current = null
      }
      streamBufRef.current = ''
      answerStartedRef.current = true
      assistantRef.current = event.result
      setPrepText('')
      setAnswerStarted(true)
      setStreamHint(null)
      setAssistantText(event.result)
    }
  }

  async function sendMessage(content: string) {
    if (sessionId == null || streaming) return
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    resetStreamPaint()
    answerStartedRef.current = false
    assistantRef.current = ''
    setPendingUser(content)
    setAssistantText('')
    setPrepText('')
    setAnswerStarted(false)
    setStreamHint('正在连接')
    setStreaming(true)
    try {
      await sendChatMessageStream(
        sessionId,
        { content, provider_id: providerId },
        handleStreamEvent,
        ac.signal
      )
      const now = new Date().toISOString()
      queryClient.setQueryData<ChatMessage[]>(['prompt-chat-messages', sessionId], (old = []) => [
        ...old,
        {
          id: -Date.now(),
          session_id: sessionId,
          role: 'user',
          content,
          created_at: now,
        },
        {
          id: -Date.now() - 1,
          session_id: sessionId,
          role: 'assistant',
          content: assistantRef.current,
          created_at: now,
        },
      ])
      const generated = completeGeneratedPrompt(assistantRef.current)
      setPendingUser(null)
      setAssistantText('')
      setAnswerStarted(false)
      answerStartedRef.current = false
      if (generated) setSaveStamp((stamp) => stamp + 1)
      await queryClient.invalidateQueries({ queryKey: ['prompt-chat-messages', sessionId] })
      await queryClient.invalidateQueries({ queryKey: ['prompt-chat-sessions'] })
    } catch (err) {
      if (!(err instanceof StreamAbortError)) {
        toast.error(err instanceof Error ? err.message : '发送失败')
      }
      await queryClient.invalidateQueries({ queryKey: ['prompt-chat-messages', sessionId] })
      setPendingUser(null)
      setAssistantText('')
      setAnswerStarted(false)
      answerStartedRef.current = false
    } finally {
      if (abortRef.current === ac) {
        resetStreamPaint()
        setStreaming(false)
        setStreamHint(null)
      }
    }
  }

  const generatedPrompt = useMemo(() => {
    const texts = messages.filter((message) => message.role === 'assistant').map((message) => message.content)
    if (answerStarted && assistantText) texts.push(assistantText)
    for (let index = texts.length - 1; index >= 0; index -= 1) {
      const body = completeGeneratedPrompt(texts[index] ?? '')
      if (body) return body
    }
    return null
  }, [messages, answerStarted, assistantText])

  function pickLibraryItem(body: string) {
    if (extractVariables(body).length) setInsertBody(body)
    else pushDraft(body)
    setShowLibrary(false)
  }

  async function newSession() {
    const s = await createChatSession({
      title: `对话 ${new Date().toLocaleString()}`,
      provider_id: providerId,
    })
    await queryClient.invalidateQueries({ queryKey: ['prompt-chat-sessions'] })
    setParams({ session: String(s.id) })
    setSessionsOpen(false)
  }

  return (
    <div
      className="flex h-full min-h-0 flex-col overflow-hidden min-[1100px]:flex-row"
      data-testid="prompt-chat-page"
    >
      <section className="flex min-h-0 min-w-0 flex-1 flex-col p-4">
        <div className="mb-3 flex shrink-0 items-center gap-2">
          <Popover open={sessionsOpen} onOpenChange={setSessionsOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="apple-press inline-flex h-11 max-w-full items-center gap-2 rounded-xl bg-black/[0.05] px-3 text-[14px] hover:bg-black/[0.08] min-[1024px]:h-9 min-[1024px]:max-w-[220px] min-[1024px]:text-[13px] dark:bg-white/10 dark:hover:bg-white/[0.16]"
                aria-label="会话"
                aria-expanded={sessionsOpen}
              >
                <History className="h-3.5 w-3.5 shrink-0 text-[#6e6e73]" aria-hidden />
                <span className="truncate">
                  {sessions.find((session) => session.id === sessionId)?.title ?? '会话'}
                </span>
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              sideOffset={8}
              className="flex max-h-[min(440px,70vh)] w-[min(280px,calc(100vw-2rem))] flex-col p-2"
            >
              <label className="relative mb-2 block shrink-0">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  className="h-8 w-full rounded-lg border border-border bg-transparent pl-8 pr-2 text-[13px] outline-none placeholder:text-muted-foreground"
                  data-swarm-target=""
                  placeholder="搜索会话"
                  aria-label="搜索会话"
                  value={sessionQuery}
                  onChange={(event) => setSessionQuery(event.target.value)}
                />
              </label>
              <SessionGroups
                sessions={sessions}
                query={sessionQuery}
                activeId={sessionId}
                onOpen={(id) => {
                  setParams({ session: String(id) })
                  setSessionsOpen(false)
                }}
                onDelete={async (id) => {
                  await deleteChatSession(id)
                  await queryClient.invalidateQueries({ queryKey: ['prompt-chat-sessions'] })
                  if (sessionId === id) setParams({})
                }}
              />
            </PopoverContent>
          </Popover>
          <button
            type="button"
            className="apple-press grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-black/[0.05] text-[#6e6e73] hover:bg-black/[0.08] min-[1024px]:h-9 min-[1024px]:w-9 dark:bg-white/10 dark:hover:bg-white/[0.16]"
            aria-label="新建会话"
            onClick={() => void newSession()}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        {!sessionId ? (
          <p className="text-sm text-muted-foreground">
            <TextType as="span" text="新建或选择一个会话开始" loop={false} showCursor={false} typingSpeed={28} />
          </p>
        ) : (
          <>
            <div className="mb-3 flex shrink-0 flex-wrap items-center gap-2">
              <input
                className={cn(field, 'h-9 flex-1')}
                data-swarm-target=""
                defaultValue={sessions.find((s) => s.id === sessionId)?.title}
                key={sessionId}
                onBlur={async (e) => {
                  const title = e.target.value.trim()
                  if (!title) return
                  await updateChatSession(sessionId, { title })
                  await queryClient.invalidateQueries({
                    queryKey: ['prompt-chat-sessions'],
                  })
                }}
                aria-label="会话标题"
              />
              <Popover open={showLibrary} onOpenChange={setShowLibrary}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="apple-press inline-flex h-9 shrink-0 items-center gap-2 rounded-xl bg-black/[0.05] px-3 text-[13px] hover:bg-black/[0.08] dark:bg-white/10 dark:hover:bg-white/[0.16]"
                    aria-expanded={showLibrary}
                  >
                    <Library className="h-3.5 w-3.5 shrink-0 text-[#6e6e73]" aria-hidden />
                    从库插入
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  side="bottom"
                  sideOffset={8}
                  className="flex max-h-[min(440px,70vh)] w-[min(280px,calc(100vw-2rem))] flex-col p-2"
                >
                  <label className="relative mb-2 block shrink-0">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <input
                      className="h-8 w-full rounded-lg border border-border bg-transparent pl-8 pr-2 text-[13px] outline-none placeholder:text-muted-foreground"
                      data-swarm-target=""
                      placeholder="搜索 Prompt"
                      aria-label="搜索 Prompt"
                      value={libraryQuery}
                      onChange={(event) => setLibraryQuery(event.target.value)}
                    />
                  </label>
                  <LibraryInsertList items={library} query={libraryQuery} onPick={pickLibraryItem} />
                </PopoverContent>
              </Popover>
            </div>

            <div ref={threadRef} className="min-h-0 flex-1 space-y-5 overflow-y-auto">
              {loadingMessages && messages.length === 0 ? (
                <p className="px-1 text-sm text-muted-foreground">加载消息…</p>
              ) : messages.length === 0 && !pendingUser ? (
                <p className="px-1 text-sm text-muted-foreground">
                  先说你想让提示词做什么。我会一次问一件事，问完再请你确认生成。
                </p>
              ) : (
                messages.map((m) =>
                  m.role === 'user' ? (
                    <UserTurn key={m.id}>{m.content}</UserTurn>
                  ) : (
                    <AssistantTurn key={m.id}>{displayChatText(m.content)}</AssistantTurn>
                  )
                )
              )}
              {pendingUser &&
              !messages.some(
                (m, index) =>
                  m.role === 'user' && m.content === pendingUser && index >= messages.length - 2
              ) ? (
                <UserTurn>{pendingUser}</UserTurn>
              ) : null}
              {streaming && !answerStarted ? (
                <div
                  data-testid="chat-reply-loading"
                  className="px-1 py-2"
                  role="status"
                  aria-live="polite"
                  aria-busy="true"
                >
                  <ThoughtLine
                    working
                    label={streamHint || '生成中'}
                    doneLabel="回复完成"
                    showTimer
                    fontSize={14}
                    steps={prepText.split('\n').map((line) => line.trim()).filter(Boolean).slice(-4)}
                  />
                  {prepText ? (
                    <pre className="mt-3 max-h-32 overflow-y-auto whitespace-pre-wrap font-sans text-sm leading-6 text-muted-foreground">
                      {prepText}
                    </pre>
                  ) : null}
                </div>
              ) : null}
              {answerStarted &&
              !(
                messages[messages.length - 1]?.role === 'assistant' &&
                messages[messages.length - 1]?.content === assistantText
              ) ? (
                <AssistantTurn>{displayChatText(assistantText)}</AssistantTurn>
              ) : null}
              {generatedPrompt && !streaming ? (
                <GenerationSavePanel
                  body={generatedPrompt}
                  kind="design"
                  active
                  stamp={saveStamp}
                />
              ) : null}
            </div>

            <div className="mt-3 w-full shrink-0">
              <div className="mb-2 flex justify-end">
                <button
                  type="button"
                  className="apple-press h-9 rounded-xl bg-black/[0.05] px-3 text-[13px] disabled:opacity-40 dark:bg-white/10"
                  disabled={streaming || messages.every((message) => message.role !== 'user')}
                  onClick={() => void sendMessage(CONFIRM_GENERATE_MESSAGE)}
                >
                  确认生成
                </button>
              </div>
              <PromptBar
                key={sessionId}
                className="prompt-bar--full"
                placeholder="补充要求，或回答上面的问题"
                sources={[]}
                commands={[]}
                models={[]}
                efforts={[]}
                width={960}
                radius={16}
                maxRows={5}
                busy={streaming}
                incoming={incoming}
                background={dark ? '#27272a' : '#f2f2f7'}
                color={dark ? '#f5f5f5' : '#1d1d1f'}
                menuBackground={dark ? '#323236' : '#ffffff'}
                onSend={(text) => void sendMessage(text)}
              />
            </div>
          </>
        )}
      </section>

      <VariableFillDialog
        body={insertBody ?? ''}
        open={insertBody != null}
        onClose={() => setInsertBody(null)}
        onFilled={(text) => pushDraft(text)}
      />
    </div>
  )
}
