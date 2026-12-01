import { useEffect, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import {
  Bot,
  Check,
  Copy,
  Cpu,
  KeyRound,
  FolderInput,
  Loader2,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Wifi,
  Zap,
} from 'lucide-react'
import { SettingsSubnav } from '@/components/SettingsSubnav'
import { GlowCard } from '@/components/GlowCard'
import { btnDanger, btnGhost, btnPrimary } from '@/lib/appleControls'
import { cn } from '@/lib/utils'
import {
  deleteModelProvider,
  fetchModelProviders,
  fetchProviderModels,
  saveModelProvider,
  testModelProvider,
  type ModelProtocol,
  type ModelProvider,
  type ModelProviderInput,
} from '@/api/model-provider'
import {
  PROVIDER_PRESETS,
  getPreset,
  matchPresetId,
  requiresFixedTemperature,
  type ProviderPresetId,
} from '@/features/settings/providerPresets'
import {
  loadLocalAgentConfigs,
  readAgentConfigFiles,
  verifyImportedProvider,
} from '@/features/settings/localModels'
import { filterModels } from '@/features/settings/modelFuzzy'

const emptyForm: ModelProviderInput = {
  name: '',
  protocol: 'openai_compatible',
  base_url: '',
  api_key: '',
  model: '',
  custom_headers: {},
  timeout_seconds: 120,
  temperature: 0.1,
  max_tokens: 8192,
  enabled: true,
  is_default: true,
}

const PROTOCOL_META: Record<
  ModelProtocol,
  { label: string; hint: string; accent: string; icon: typeof Bot }
> = {
  openai_compatible: {
    label: 'OpenAI 兼容',
    hint: '通用兼容端点 / 中转',
    accent: 'bg-[#f2f2f7] text-[#1d1d1f] dark:bg-white/10 dark:text-white',
    icon: Zap,
  },
  anthropic: {
    label: 'Anthropic',
    hint: 'Claude 官方或兼容端',
    accent: 'bg-[#f2f2f7] text-[#1d1d1f] dark:bg-white/10 dark:text-white',
    icon: Sparkles,
  },
  gemini: {
    label: 'Gemini',
    hint: 'Google AI Studio',
    accent: 'bg-[#f2f2f7] text-[#1d1d1f] dark:bg-white/10 dark:text-white',
    icon: Bot,
  },
  ollama: {
    label: 'Ollama',
    hint: '本地推理服务',
    accent: 'bg-[#f2f2f7] text-[#1d1d1f] dark:bg-white/10 dark:text-white',
    icon: Cpu,
  },
}

const pageMotion = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  transition: { duration: 0.28, ease: [0.32, 0.72, 0, 1] as const },
}

const listItemMotion = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
}

function providerKey(baseUrl: string, model: string) {
  return `${baseUrl.replace(/\/+$/, '')} ${model}`
}

function errorMessage(error: unknown): string {
  const value = error as {
    response?: { data?: { detail?: string; message?: string } }
    message?: string
  }
  return (
    value.response?.data?.detail || value.response?.data?.message || value.message || '操作失败'
  )
}

function textToHeaders(text: string): Record<string, string> {
  return Object.fromEntries(
    text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const index = line.indexOf(':')
        if (index < 1) throw new Error(`请求头格式错误：${line}`)
        return [line.slice(0, index).trim(), line.slice(index + 1).trim()]
      })
  )
}

function headersToText(headers: Record<string, string>): string {
  return Object.entries(headers)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n')
}


function providerToForm(provider: ModelProvider): ModelProviderInput {
  return {
    name: provider.name,
    protocol: provider.protocol,
    base_url: provider.base_url,
    api_key: provider.api_key,
    model: provider.model,
    custom_headers: provider.custom_headers,
    timeout_seconds: provider.timeout_seconds,
    temperature: provider.temperature,
    max_tokens: provider.max_tokens,
    enabled: provider.enabled,
    is_default: provider.is_default,
  }
}

function FieldLabel({
  children,
  hint,
}: {
  children: ReactNode
  hint?: string
}) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="font-medium text-foreground">{children}</span>
      {hint ? <span className="text-xs font-normal text-muted-foreground">{hint}</span> : null}
    </span>
  )
}

function inputClassName(extra?: string) {
  return cn(
    'w-full rounded-xl border border-transparent bg-[#f2f2f7] px-3 py-2.5 text-[15px] text-[#1d1d1f]',
    'outline-none transition placeholder:text-[#86868b] focus:border-[#0071e3] focus:bg-white focus:ring-4 focus:ring-[#0071e3]/15',
    'dark:bg-white/[0.06] dark:text-white dark:focus:border-[#2997ff] dark:focus:bg-white/[0.08] dark:focus:ring-[#2997ff]/20',
    extra
  )
}

export function ModelSettings() {
  const queryClient = useQueryClient()
  // undefined = 尚未初始化（自动选中第一条）；null = 新建；number = 编辑已有
  const [editingId, setEditingId] = useState<number | null | undefined>(undefined)
  const [form, setForm] = useState<ModelProviderInput>(emptyForm)
  const [headerText, setHeaderText] = useState('')
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(
    null
  )
  const [importing, setImporting] = useState(false)
  const [copiedKey, setCopiedKey] = useState(false)
  const [availableModels, setAvailableModels] = useState<string[]>([])
  const [modelFilter, setModelFilter] = useState('')
  const [presetId, setPresetId] = useState<ProviderPresetId>('openai_compatible')
  const isEditingExisting = typeof editingId === 'number'

  const { data: providers = [], isLoading } = useQuery({
    queryKey: ['model-providers'],
    queryFn: fetchModelProviders,
  })

  useEffect(() => {
    // 仅在首次加载且未进入新建态时，自动选中第一条
    if (editingId !== undefined || providers.length === 0) return
    selectProvider(providers[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId, providers])

  const saveMutation = useMutation({
    mutationFn: () =>
      saveModelProvider(
        { ...form, custom_headers: textToHeaders(headerText) },
        editingId ?? undefined
      ),
    onSuccess: async (provider) => {
      applyProvider(provider)
      setNotice({ type: 'success', message: '配置已加密保存' })
      await queryClient.invalidateQueries({ queryKey: ['model-providers'] })
    },
    onError: (error) => setNotice({ type: 'error', message: errorMessage(error) }),
  })

  const testMutation = useMutation({
    mutationFn: async () => {
      const id = editingId!
      const payload = { ...form, custom_headers: textToHeaders(headerText) }
      try {
        const message = await testModelProvider(id)
        const saved = await saveModelProvider({ ...payload, enabled: true }, id)
        return { enabled: true, message: `连接成功：${message}`, saved }
      } catch (error) {
        const saved = await saveModelProvider({ ...payload, enabled: false }, id)
        return { enabled: false, message: errorMessage(error), saved }
      }
    },
    onSuccess: async (result) => {
      applyProvider(result.saved)
      setNotice({ type: result.enabled ? 'success' : 'error', message: result.message })
      await queryClient.invalidateQueries({ queryKey: ['model-providers'] })
    },
    onError: (error) => setNotice({ type: 'error', message: errorMessage(error) }),
  })

  const modelsMutation = useMutation({
    mutationFn: () => fetchProviderModels(editingId!),
    onSuccess: (models) => {
      setAvailableModels(models)
      setModelFilter('')
      setNotice({
        type: 'info',
        message: models.length
          ? `已获取 ${models.length} 个模型，可搜索后点击填入`
          : '服务未返回模型列表',
      })
    },
    onError: (error) => setNotice({ type: 'error', message: errorMessage(error) }),
  })

  function applyProvider(provider: ModelProvider) {
    setEditingId(provider.id)
    setForm(providerToForm(provider))
    setHeaderText(headersToText(provider.custom_headers))
    setPresetId(matchPresetId(provider.protocol, provider.base_url))
    setAvailableModels([])
    setModelFilter('')
    setNotice(null)
  }

  function selectProvider(provider: ModelProvider) {
    applyProvider(provider)
  }

  function startNewProvider() {
    setEditingId(null)
    setForm(emptyForm)
    setHeaderText('')
    setPresetId('openai_compatible')
    setAvailableModels([])
    setModelFilter('')
    setNotice(null)
  }

  async function importLocalModels() {
    setImporting(true)
    setNotice(null)
    try {
      const found = readAgentConfigFiles(await loadLocalAgentConfigs())
      if (!found.length) {
        setNotice({
          type: 'info',
          message: '本机的 Claude、Codex、Gemini、Pi、Cline 都没有读到可用配置。',
        })
        return
      }
      setNotice({ type: 'info', message: '正在测试连通，通过后才会启用' })
      const foundKeys = new Set(found.map((item) => providerKey(item.baseUrl, item.model)))
      let assignedDefault = providers.some(
        (provider) =>
          provider.enabled &&
          provider.is_default &&
          !foundKeys.has(providerKey(provider.base_url, provider.model))
      )
      let connected = 0
      for (const item of found) {
        const existing = providers.find(
          (provider) => providerKey(provider.base_url, provider.model) === providerKey(item.baseUrl, item.model)
        )
        const keepDefault = Boolean(existing?.is_default) || !assignedDefault
        const result = await verifyImportedProvider(item, existing?.id, keepDefault, {
          save: saveModelProvider,
          test: testModelProvider,
        })
        if (result.enabled) {
          connected += 1
          if (keepDefault) assignedDefault = true
          if (editingId === result.id) set('enabled', true)
        } else if (editingId === result.id) {
          set('enabled', false)
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['model-providers'] })
      setNotice({
        type: connected ? 'success' : 'info',
        message:
          connected === found.length
            ? `已导入 ${connected} 个，全部连通并已启用`
            : `已导入 ${found.length} 个，${connected} 个连通并已启用，其余未启用`,
      })
    } catch (error) {
      setNotice({ type: 'error', message: errorMessage(error) })
    } finally {
      setImporting(false)
    }
  }

  function applyPreset(nextId: ProviderPresetId) {
    const preset = getPreset(nextId)
    setPresetId(nextId)
    setForm((current) => {
      const previous = getPreset(presetId)
      const nameWasPreset =
        !current.name.trim() ||
        PROVIDER_PRESETS.some((p) => p.defaultName && p.defaultName === current.name.trim())
      return {
        ...current,
        protocol: preset.protocol,
        base_url: preset.base_url || (nextId === 'openai_compatible' ? '' : current.base_url),
        model:
          preset.model ||
          (previous.model && current.model === previous.model ? '' : current.model),
        name: nameWasPreset ? preset.defaultName || '' : current.name,
      }
    })
  }

  const set = <K extends keyof ModelProviderInput>(key: K, value: ModelProviderInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }))

  const activePreset = getPreset(presetId)
  const protocolMeta = PROTOCOL_META[form.protocol]
  const ProtocolIcon = protocolMeta.icon
  const filteredModels =
    availableModels.length > 0 ? filterModels(availableModels, modelFilter) : []

  function selectModel(name: string) {
    setForm((current) => ({
      ...current,
      model: name,
      temperature: requiresFixedTemperature(name) ? 1 : current.temperature,
    }))
    setModelFilter('')
  }


  async function copyApiKey() {
    if (!form.api_key) return
    await navigator.clipboard.writeText(form.api_key)
    setCopiedKey(true)
    window.setTimeout(() => setCopiedKey(false), 1600)
  }

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] dark:bg-black dark:text-[#f5f5f7]">

      <div className="mx-auto w-full max-w-[1080px] space-y-8 px-4 py-10 sm:px-6">
        <header className="space-y-4">
          <div>
            <h1 className="text-[34px] font-semibold leading-none tracking-[-0.03em]">模型设置</h1>
            <p className="mt-2 text-[15px] text-[#6e6e73] dark:text-[#a1a1a6]">配置各模块共用的模型服务</p>
          </div>
          <SettingsSubnav />
        </header>

        <motion.div
          {...pageMotion}
          transition={{ ...pageMotion.transition, delay: 0.06 }}
          className="grid w-full gap-6 lg:grid-cols-[280px_1fr]"
        >
        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <GlowCard animated className="overflow-hidden">
            <div className="p-4">
              <button
                type="button"
                onClick={startNewProvider}
                className={`${btnPrimary} w-full`}
              >
                <Plus className="h-4 w-4" />
                新增配置
              </button>
              <button
                type="button"
                className={`${btnGhost} mt-2 w-full`}
                disabled={importing}
                onClick={() => void importLocalModels()}
              >
                {importing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FolderInput className="h-4 w-4" />
                )}
                导入 Agent 配置
              </button>

              <div className="mt-4 space-y-2">
                {isLoading &&
                  Array.from({ length: 3 }).map((_, index) => (
                    <div
                      key={index}
                      className="h-[72px] animate-pulse rounded-xl border border-border/60 bg-muted/40"
                    />
                  ))}

                {!isLoading && providers.length === 0 && editingId !== null && (
                  <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
                    暂无配置，点击上方按钮创建
                  </p>
                )}

                <AnimatePresence initial={false}>
                  {editingId === null && (
                    <motion.button
                      key="draft-new"
                      type="button"
                      layout
                      {...listItemMotion}
                      transition={{ duration: 0.28 }}
                      onClick={startNewProvider}
                      className={cn(
                        'group relative w-full overflow-hidden rounded-xl border px-3 py-3 text-left transition-all duration-300',
                        'border-primary/60 bg-primary/5 shadow-[0_0_0_1px_hsl(var(--primary)/0.25)]'
                      )}
                      aria-current="true"
                    >
                      <span className="absolute inset-y-0 left-0 w-1 rounded-r-full bg-sky-500 opacity-100" />
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0">
                          <span className="flex items-center gap-2 text-sm font-medium">
                            <span
                              className={cn(
                                'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                                protocolMeta.accent
                              )}
                            >
                              <ProtocolIcon className="h-3.5 w-3.5" />
                            </span>
                            <span className="truncate">
                              {form.name.trim() || '未命名配置'}
                            </span>
                          </span>
                          <span className="mt-1.5 block truncate pl-9 text-xs text-muted-foreground">
                            {form.model.trim() || '填写右侧表单后保存'}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <span className="rounded-full border border-dashed border-primary/40 px-2 py-0.5 text-[10px] font-medium text-primary">
                            新建中
                          </span>
                          <span className="h-2 w-2 rounded-full bg-[#ff9f0a]" />
                        </span>
                      </span>
                    </motion.button>
                  )}

                  {providers.map((provider, index) => {
                    const meta = PROTOCOL_META[provider.protocol]
                    const Icon = meta.icon
                    const selected = editingId === provider.id

                    return (
                      <motion.button
                        key={provider.id}
                        type="button"
                        layout
                        {...listItemMotion}
                        transition={{ delay: index * 0.04, duration: 0.28 }}
                        onClick={() => selectProvider(provider)}
                        className={cn(
                          'group relative w-full overflow-hidden rounded-xl border px-3 py-3 text-left transition-all duration-300',
                          selected
                            ? 'border-primary/60 bg-primary/5 shadow-[0_0_0_1px_hsl(var(--primary)/0.25)]'
                            : 'border-border/70 bg-background/50 hover:border-primary/30 hover:bg-accent/40'
                        )}
                      >
                        <span
                          className={cn(
                            // 暗色主题 --primary 接近白，勿用 bg-primary，否则像一条白竖线
                            'absolute inset-y-0 left-0 w-1 rounded-r-full bg-sky-500 transition-opacity duration-300',
                            selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-40'
                          )}
                        />
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0">
                            <span className="flex items-center gap-2 text-sm font-medium">
                              <span
                                className={cn(
                                  'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                                  meta.accent
                                )}
                              >
                                <Icon className="h-3.5 w-3.5" />
                              </span>
                              <span className="truncate">{provider.name}</span>
                            </span>
                            <span className="mt-1.5 block truncate pl-9 text-xs text-muted-foreground">
                              {provider.model}
                            </span>
                          </span>
                          <span className="flex shrink-0 flex-col items-end gap-1">
                            {provider.is_default && (
                              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                                默认
                              </span>
                            )}
                            {provider.enabled ? (
                              <span className="h-2 w-2 rounded-full bg-[#34c759]" />
                            ) : (
                              <span className="h-2 w-2 rounded-full bg-muted-foreground/40" />
                            )}
                          </span>
                        </span>
                      </motion.button>
                    )
                  })}
                </AnimatePresence>
              </div>
            </div>
          </GlowCard>
        </aside>

        <AnimatePresence mode="wait">
          <motion.form
            key={isEditingExisting ? String(editingId) : 'new'}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.25, 0.1, 0.25, 1] }}
            onSubmit={(event) => {
              event.preventDefault()
              setNotice(null)
              saveMutation.mutate()
            }}
            className="min-w-0 space-y-5"
          >
            <GlowCard animated>
              <div className="border-b border-border/60 px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[22px] font-semibold tracking-[-0.022em]">
                      {isEditingExisting ? '编辑模型配置' : '新建模型配置'}
                    </h2>
                  </div>
                  <span
                    className={cn(
                      'inline-flex items-center gap-2 rounded-full bg-[#f2f2f7] px-3 py-1 text-[13px] font-medium dark:bg-white/10',
                      protocolMeta.accent
                    )}
                  >
                    <ProtocolIcon className="h-3.5 w-3.5" />
                    {protocolMeta.label}
                  </span>
                </div>
              </div>

              <div className="space-y-5 p-4 sm:p-5">
                <section className="grid gap-4 sm:grid-cols-2">
                  <label className="space-y-2 text-sm">
                    <FieldLabel>配置名称</FieldLabel>
                    <input
                      required
                      value={form.name}
                      onChange={(e) => set('name', e.target.value)}
                      className={inputClassName()}
                      placeholder="例如：DeepSeek 生产"
                    />
                  </label>
                  <label className="space-y-2 text-sm">
                    <FieldLabel hint={activePreset.hint}>协议 / 厂商</FieldLabel>
                    <select
                      value={presetId}
                      onChange={(e) => applyPreset(e.target.value as ProviderPresetId)}
                      className={inputClassName()}
                    >
                      <optgroup label="国产厂商（OpenAI 兼容）">
                        {PROVIDER_PRESETS.filter((p) => p.group === 'domestic').map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="通用协议">
                        {PROVIDER_PRESETS.filter((p) => p.group === 'general').map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </label>
                </section>

                <section className="space-y-4 rounded-2xl border border-border/60 bg-muted/20 p-4">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <KeyRound className="h-4 w-4 text-primary" />
                    连接凭证
                  </div>
                  <label className="block space-y-2 text-sm">
                    <FieldLabel hint="支持 http(s) 完整地址，末尾无需斜杠">API 地址</FieldLabel>
                    <input
                      required
                      type="url"
                      value={form.base_url}
                      onChange={(e) => set('base_url', e.target.value)}
                      placeholder="https://api.example.com/v1"
                      className={inputClassName('font-mono text-xs sm:text-sm')}
                    />
                  </label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="space-y-2 text-sm">
                      <FieldLabel hint="可先留空：保存后点「读取模型列表」，搜索后点选填入">模型</FieldLabel>
                      <input
                        value={form.model}
                        onChange={(e) => {
                          const model = e.target.value
                          setForm((current) => ({
                            ...current,
                            model,
                            temperature: requiresFixedTemperature(model)
                              ? 1
                              : current.temperature,
                          }))
                        }}
                        className={inputClassName('font-mono text-xs sm:text-sm')}
                        placeholder="deepseek-chat（可先留空）"
                      />
                    </label>
                    <label className="space-y-2 text-sm">
                      <FieldLabel hint="明文显示，保存时加密存储">API Key</FieldLabel>
                      <div className="relative">
                        <input
                          type="text"
                          value={form.api_key}
                          onChange={(e) => set('api_key', e.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="sk-..."
                          className={inputClassName('pr-10 font-mono text-xs sm:text-sm')}
                        />
                        <button
                          type="button"
                          aria-label="复制 API Key"
                          disabled={!form.api_key}
                          onClick={() => void copyApiKey()}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
                        >
                          {copiedKey ? (
                            <Check className="h-4 w-4 text-primary" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </label>
                  </div>
                  {availableModels.length > 0 ? (
                    <div className="space-y-2 rounded-xl border border-border/60 bg-muted/15 p-3">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                        <input
                          type="search"
                          value={modelFilter}
                          onChange={(e) => setModelFilter(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && filteredModels[0]) {
                              e.preventDefault()
                              selectModel(filteredModels[0])
                            }
                          }}
                          placeholder={`在 ${availableModels.length} 个模型中模糊搜索…`}
                          className={inputClassName('py-2 pl-8 pr-3 font-mono text-xs')}
                          aria-label="搜索模型列表"
                          autoFocus
                        />
                      </div>
                      <div
                        className="max-h-48 overflow-y-auto rounded-xl border border-border/70 bg-background/70 p-1.5"
                        role="listbox"
                        aria-label="可选模型"
                      >
                        {filteredModels.length > 0 ? (
                          filteredModels.map((name) => (
                            <button
                              key={name}
                              type="button"
                              role="option"
                              aria-selected={form.model === name}
                              className={cn(
                                'flex w-full items-center rounded-lg px-2.5 py-1.5 text-left font-mono text-xs transition-colors',
                                form.model === name
                                  ? 'bg-primary/10 text-primary'
                                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                              )}
                              onClick={() => selectModel(name)}
                            >
                              {name}
                            </button>
                          ))
                        ) : (
                          <p className="px-2.5 py-2 text-xs text-muted-foreground">
                            无匹配模型，试试更短的关键字
                          </p>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        显示 {filteredModels.length}
                        {modelFilter.trim() ? ' 个匹配' : ' 个'}
                        {availableModels.length > filteredModels.length
                          ? `（共 ${availableModels.length}）`
                          : ''}
                        ，点击即可填入上方「模型」
                      </p>
                    </div>
                  ) : null}
                  <label className="block space-y-2 text-sm">
                    <FieldLabel hint="每行一个，格式 Name: Value">自定义请求头</FieldLabel>
                    <textarea
                      value={headerText}
                      onChange={(e) => setHeaderText(e.target.value)}
                      placeholder="X-API-Key: value&#10;HTTP-Referer: https://example.com"
                      rows={3}
                      className={inputClassName('resize-y font-mono text-xs')}
                    />
                  </label>
                </section>

                <section className="grid gap-4 sm:grid-cols-3">
                  <label className="space-y-2 text-sm">
                    <FieldLabel>超时（秒）</FieldLabel>
                    <input
                      type="number"
                      min={5}
                      max={300}
                      value={form.timeout_seconds}
                      onChange={(e) => set('timeout_seconds', Number(e.target.value))}
                      className={inputClassName()}
                    />
                  </label>
                  <label className="space-y-2 text-sm">
                    <FieldLabel
                      hint={
                        requiresFixedTemperature(form.model)
                          ? '当前模型仅允许温度为 1'
                          : undefined
                      }
                    >
                      温度
                    </FieldLabel>
                    <input
                      type="number"
                      min={0}
                      max={2}
                      step={0.1}
                      value={form.temperature}
                      disabled={requiresFixedTemperature(form.model)}
                      onChange={(e) => set('temperature', Number(e.target.value))}
                      className={inputClassName()}
                    />
                  </label>
                  <label className="space-y-2 text-sm">
                    <FieldLabel>最大输出</FieldLabel>
                    <input
                      type="number"
                      min={256}
                      value={form.max_tokens}
                      onChange={(e) => set('max_tokens', Number(e.target.value))}
                      className={inputClassName()}
                    />
                  </label>
                </section>

                <div className="flex flex-wrap gap-3">
                  <label
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-all duration-200',
                      form.enabled
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-border bg-background/60 text-muted-foreground'
                    )}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={form.enabled}
                      onChange={(e) => set('enabled', e.target.checked)}
                    />
                    <span
                      className={cn(
                        'h-2 w-2 rounded-full transition-colors',
                        form.enabled ? 'bg-emerald-500' : 'bg-muted-foreground/40'
                      )}
                    />
                    启用
                  </label>
                </div>
              </div>
            </GlowCard>

            <AnimatePresence>
              {notice && (
                <motion.p
                  role="status"
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22 }}
                  className={cn(
                    'rounded-xl border px-4 py-3 text-sm shadow-sm',
                    notice.type === 'error' &&
                      'border-destructive/30 bg-destructive/10 text-destructive',
                    notice.type === 'success' && 'border-primary/30 bg-primary/10 text-primary',
                    notice.type === 'info' && 'border-border bg-muted/60 text-foreground'
                  )}
                >
                  {notice.message}
                </motion.p>
              )}
            </AnimatePresence>

            <div className="flex flex-wrap gap-2 border-t border-border/60 pt-5">
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className={btnPrimary}
              >
                {saveMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                保存配置
              </button>
              <button
                type="button"
                disabled={!editingId || testMutation.isPending}
                onClick={() => testMutation.mutate()}
                className={btnGhost}
              >
                {testMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Wifi className="h-4 w-4" />
                )}
                测试连接
              </button>
              <button
                type="button"
                disabled={!editingId || modelsMutation.isPending}
                onClick={() => modelsMutation.mutate()}
                className={btnGhost}
              >
                {modelsMutation.isPending ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    读取中...
                  </span>
                ) : (
                  '读取模型列表'
                )}
              </button>
              {editingId && (
                <button
                  type="button"
                  aria-label="删除配置"
                  onClick={async () => {
                    if (!confirm('确认删除此模型配置？')) return
                    await deleteModelProvider(editingId)
                    startNewProvider()
                    await queryClient.invalidateQueries({ queryKey: ['model-providers'] })
                  }}
                  className={`${btnDanger} ml-auto`}
                >
                  <Trash2 className="h-4 w-4" />
                  删除
                </button>
              )}
            </div>
          </motion.form>
        </AnimatePresence>
        </motion.div>
      </div>
    </div>
    </MotionConfig>
  )
}
