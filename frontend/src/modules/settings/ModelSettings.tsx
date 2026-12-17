import { useEffect, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import {
  Bot,
  Cpu,
  KeyRound,
  FolderInput,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Wifi,
  Zap,
} from 'lucide-react'
import { SettingsSubnav } from '@/components/SettingsSubnav'
import { useT, type MessageKey } from '@/i18n/locale'
import { GlowCard } from '@/components/GlowCard'
import AnimatedList, { type AnimatedListItem } from '@/components/react-bits/AnimatedList/AnimatedList'
import KeyReveal from '@/components/react-bits/KeyReveal/KeyReveal'
import { FieldGlideSelect } from '@/components/react-bits/GlideSelect/FieldGlideSelect'
import { useListTheme } from '@/components/react-bits/AnimatedList/useListTheme'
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
} from '@/modules/settings/providerPresets'
import {
  loadLocalAgentConfigs,
  LocalConfigMiss,
  readAgentConfigFiles,
  saveImportedProvider,
} from '@/modules/settings/localModels'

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

const PROTOCOL_META: Record<ModelProtocol, { icon: typeof Bot }> = {
  openai_compatible: { icon: Zap },
  anthropic: { icon: Sparkles },
  gemini: { icon: Bot },
  ollama: { icon: Cpu },
}

const PRESET_LABEL: Partial<Record<ProviderPresetId, MessageKey>> = {
  qwen: 'models.preset.qwen',
  zhipu: 'models.preset.zhipu',
  moonshot: 'models.preset.moonshot',
  siliconflow: 'models.preset.siliconflow',
  openai_compatible: 'models.preset.openai',
}

const PRESET_HINT: Record<ProviderPresetId, MessageKey> = {
  deepseek: 'models.preset.deepseekHint',
  qwen: 'models.preset.qwenHint',
  zhipu: 'models.preset.zhipuHint',
  moonshot: 'models.preset.moonshotHint',
  siliconflow: 'models.preset.siliconflowHint',
  openai_compatible: 'models.preset.openaiHint',
  anthropic: 'models.preset.anthropicHint',
  gemini: 'models.preset.geminiHint',
  ollama: 'models.preset.ollamaHint',
}

const pageMotion = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  transition: { duration: 0.28, ease: [0.23, 1, 0.32, 1] as const },
}

function providerKey(baseUrl: string, model: string) {
  return `${baseUrl.replace(/\/+$/, '')} ${model}`
}

function errorMessage(error: unknown, fallback: string): string {
  const value = error as {
    response?: { data?: { detail?: string; message?: string } }
    message?: string
  }
  return value.response?.data?.detail || value.response?.data?.message || value.message || fallback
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

export function nextProviderAfterDelete<T extends { id: number }>(
  providers: T[],
  deletedId: number,
): T | null {
  const index = providers.findIndex((item) => item.id === deletedId)
  const remaining = providers.filter((item) => item.id !== deletedId)
  if (!remaining.length) return null
  if (index < 0) return remaining[0]
  return remaining[index] ?? remaining[remaining.length - 1]
}

export function ModelSettings() {
  const queryClient = useQueryClient()
  const t = useT()
  // undefined = 尚未初始化（自动选中第一条）；null = 新建；number = 编辑已有
  const [editingId, setEditingId] = useState<number | null | undefined>(undefined)
  const [form, setForm] = useState<ModelProviderInput>(emptyForm)
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(
    null
  )
  const [importNotice, setImportNotice] = useState<{
    type: 'success' | 'error' | 'info'
    message: string
  } | null>(null)
  const [importing, setImporting] = useState(false)
  const [replacingKey, setReplacingKey] = useState(false)
  const [availableModels, setAvailableModels] = useState<string[]>([])
  const [presetId, setPresetId] = useState<ProviderPresetId>('openai_compatible')
  const isEditingExisting = typeof editingId === 'number'

  const { data: providers = [], isLoading } = useQuery({
    queryKey: ['model-providers'],
    queryFn: fetchModelProviders,
  })
  const locked =
    isEditingExisting && providers.some((item) => item.id === editingId && item.locked)

  useEffect(() => {
    // 仅在首次加载且未进入新建态时，自动选中第一条
    if (editingId !== undefined || providers.length === 0) return
    selectProvider(providers[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId, providers])

  useEffect(() => {
    setReplacingKey(false)
  }, [editingId])

  const saveMutation = useMutation({
    mutationFn: () =>
      saveModelProvider(form, editingId ?? undefined),
    onSuccess: async (provider) => {
      applyProvider(provider)
      setNotice({ type: 'success', message: t('models.saved') })
      await queryClient.invalidateQueries({ queryKey: ['model-providers'] })
    },
    onError: (error) => setNotice({ type: 'error', message: errorMessage(error, t('models.failed')) }),
  })

  const testMutation = useMutation({
    mutationFn: async () => {
      const id = editingId!
      if (locked) {
        const message = await testModelProvider(id)
        return {
          enabled: true,
          message: t('models.connected', { message }),
          saved: null as ModelProvider | null,
        }
      }
      const payload = form
      try {
        const message = await testModelProvider(id)
        const saved = await saveModelProvider({ ...payload, enabled: true }, id)
        return { enabled: true, message: t('models.connected', { message }), saved }
      } catch (error) {
        const saved = await saveModelProvider({ ...payload, enabled: false }, id)
        return { enabled: false, message: errorMessage(error, t('models.failed')), saved }
      }
    },
    onSuccess: async (result) => {
      if (result.saved) applyProvider(result.saved)
      setNotice({ type: result.enabled ? 'success' : 'error', message: result.message })
      if (result.saved) await queryClient.invalidateQueries({ queryKey: ['model-providers'] })
    },
    onError: (error) => setNotice({ type: 'error', message: errorMessage(error, t('models.failed')) }),
  })

  const modelsMutation = useMutation({
    mutationFn: () => fetchProviderModels(editingId!),
    onSuccess: (models) => {
      setAvailableModels(models)
      setNotice({
        type: 'info',
        message: models.length
          ? t('models.modelsLoaded', { count: models.length })
          : t('models.modelsEmpty'),
      })
    },
    onError: (error) => setNotice({ type: 'error', message: errorMessage(error, t('models.failed')) }),
  })

  function applyProvider(provider: ModelProvider) {
    setEditingId(provider.id)
    setForm(providerToForm(provider))
    setPresetId(matchPresetId(provider.protocol, provider.base_url))
    setAvailableModels([])
    setNotice(null)
  }

  function selectProvider(provider: ModelProvider) {
    applyProvider(provider)
  }

  function startNewProvider() {
    setEditingId(null)
    setForm(emptyForm)
    setPresetId('openai_compatible')
    setAvailableModels([])
    setNotice(null)
  }

  function applyModel(model: string) {
    setForm((current) => ({
      ...current,
      model,
      temperature: requiresFixedTemperature(model) ? 1 : current.temperature,
    }))
  }

  async function importLocalModels() {
    setImporting(true)
    setImportNotice(null)
    try {
      const found = readAgentConfigFiles(await loadLocalAgentConfigs())
      if (!found.length) {
        setImportNotice({ type: 'error', message: t('models.importNone') })
        return
      }
      setImportNotice({ type: 'info', message: t('models.importSaving') })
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
        const result = await saveImportedProvider(item, existing?.id, keepDefault, {
          save: saveModelProvider,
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
      setImportNotice({
        type: connected ? 'success' : 'info',
        message:
          connected === found.length
            ? t('models.importAll', { count: connected })
            : t('models.importPartial', { found: found.length, connected }),
      })
    } catch (error) {
      if (error instanceof LocalConfigMiss) {
        setImportNotice({ type: 'error', message: t('models.importNone') })
        return
      }
      setImportNotice({ type: 'error', message: errorMessage(error, t('models.importNone')) })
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

  const protocolMeta = PROTOCOL_META[form.protocol]
  const ProtocolIcon = protocolMeta.icon
  const listTheme = useListTheme()
  const modelList: AnimatedListItem[] = [
    ...(editingId === null
      ? [
          {
            id: 'draft',
            title: form.name.trim() || t('models.unnamed'),
            description: form.model.trim() || t('models.draftHint'),
            icon: <ProtocolIcon className="h-4 w-4" />,
            meta: <span className="text-[11px] text-[#0071e3]">{t('models.drafting')}</span>,
          },
        ]
      : []),
    ...providers.map((provider) => {
      const Icon = PROTOCOL_META[provider.protocol].icon
      return {
        id: provider.id,
        title: provider.name,
        description: provider.model,
        icon: <Icon className="h-4 w-4" />,
        meta: (
          <span className="flex items-center gap-1.5">
            {provider.is_default ? <span className="text-[11px]">{t('models.default')}</span> : null}
            {provider.locked ? <span className="text-[11px]">{t('models.locked')}</span> : null}
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                provider.enabled ? 'bg-[#34c759]' : 'bg-[#86868b]/50'
              )}
            />
          </span>
        ),
      }
    }),
  ]
  const foundListIndex = modelList.findIndex((item) => {
    if (typeof item !== 'object') return false
    if (editingId === null) return item.id === 'draft'
    return item.id === editingId
  })
  const modelChoices =
    form.model && !availableModels.includes(form.model)
      ? [form.model, ...availableModels]
      : availableModels

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] dark:bg-black dark:text-[#f5f5f7]">

      <div className="mx-auto w-full max-w-[1080px] space-y-8 px-4 py-10 sm:px-6">
        <header className="space-y-4">
          <div>
            <h1 className="text-[34px] font-semibold leading-none tracking-[-0.03em]">{t('nav.modelSettings')}</h1>
            <p className="mt-2 text-[15px] text-[#6e6e73] dark:text-[#a1a1a6]">{t('models.subtitle')}</p>
          </div>
          <SettingsSubnav />
        </header>

        <motion.div
          {...pageMotion}
          transition={{ ...pageMotion.transition, delay: 0.06 }}
          className="grid w-full gap-6 lg:grid-cols-[280px_1fr]"
        >
        <aside className="space-y-3 lg:sticky lg:top-6 lg:self-start">
          <button
            type="button"
            onClick={startNewProvider}
            className={`${btnPrimary} w-full`}
          >
            <Plus className="h-4 w-4" />
            {t('models.new')}
          </button>
          <button
            type="button"
            className={`${btnGhost} w-full`}
            disabled={importing}
            onClick={() => void importLocalModels()}
          >
            {importing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FolderInput className="h-4 w-4" />
            )}
            {t('models.import')}
          </button>
          {importNotice ? (
            <p
              role="status"
              className={cn(
                'rounded-xl px-3 py-2 text-[13px] leading-5',
                importNotice.type === 'error' && 'bg-destructive/10 text-destructive',
                importNotice.type === 'success' && 'bg-primary/10 text-primary',
                importNotice.type === 'info' && 'bg-black/[0.05] text-[#3a3a3c] dark:bg-white/10 dark:text-[#f5f5f7]'
              )}
            >
              {importNotice.message}
            </p>
          ) : null}

          {isLoading ? (
            <p className="px-3 text-sm text-[#6e6e73]">{t('models.loading')}</p>
          ) : modelList.length === 0 ? (
            <p className="px-3 text-sm text-[#6e6e73]">{t('models.empty')}</p>
          ) : (
            <AnimatedList
              items={modelList}
              selectedIndex={foundListIndex >= 0 ? foundListIndex : undefined}
              selectOnHover
              animation="pop"
              frame={false}
              appearance="bar"
              theme={listTheme}
              width="100%"
              maxHeight="none"
              gap={6}
              radius={12}
              showGradients={false}
              displayScrollbar={false}
              onItemSelect={(item) => {
                if (typeof item !== 'object') return
                if (item.id === 'draft') {
                  startNewProvider()
                  return
                }
                const provider = providers.find((entry) => entry.id === item.id)
                if (provider) selectProvider(provider)
              }}
            />
          )}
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
              if (locked) return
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
                      {locked ? t('models.official') : isEditingExisting ? t('models.edit') : t('models.create')}
                    </h2>
                    {locked ? (
                      <p className="mt-1 text-[13px] text-muted-foreground">
                        {t('models.officialHint')}
                      </p>
                    ) : null}
                  </div>
                  {editingId && !locked ? (
                    <button
                      type="button"
                      aria-label={t('models.deleteLabel')}
                      onClick={async () => {
                        if (!confirm(t('models.deleteConfirm'))) return
                        const next = nextProviderAfterDelete(providers, editingId)
                        await deleteModelProvider(editingId)
                        if (next) selectProvider(next)
                        else startNewProvider()
                        await queryClient.invalidateQueries({ queryKey: ['model-providers'] })
                      }}
                      className={btnDanger}
                    >
                      <Trash2 className="h-4 w-4" />
                      {t('models.delete')}
                    </button>
                  ) : (
                    <span
                      className={cn(
                        'inline-flex items-center gap-2 rounded-full bg-[#f2f2f7] px-3 py-1 text-[13px] font-medium dark:bg-white/10'
                      )}
                    >
                      <ProtocolIcon className="h-3.5 w-3.5" />
                      {form.protocol === 'openai_compatible'
                        ? t('models.protocolOpenAI')
                        : form.protocol === 'anthropic'
                          ? 'Anthropic'
                          : form.protocol === 'gemini'
                            ? 'Gemini'
                            : 'Ollama'}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-5 p-4 sm:p-5">
              <fieldset disabled={locked} className="space-y-5 disabled:opacity-80">
                <section className="grid gap-4 sm:grid-cols-2">
                  <label className="space-y-2 text-sm">
                    <FieldLabel>{t('models.name')}</FieldLabel>
                    <input
                      required
                      value={form.name}
                      onChange={(e) => set('name', e.target.value)}
                      className={inputClassName()}
                      placeholder={t('models.namePlaceholder')}
                    />
                  </label>
                  <label className="space-y-2 text-sm">
                    <FieldLabel hint={t(PRESET_HINT[presetId])}>{t('models.protocol')}</FieldLabel>
                    <FieldGlideSelect
                      ariaLabel={t('models.protocol')}
                      value={presetId}
                      onChange={(next) => applyPreset(next as ProviderPresetId)}
                      options={PROVIDER_PRESETS.map((preset) => {
                        const label = PRESET_LABEL[preset.id]
                        return {
                          value: preset.id,
                          label: label ? t(label) : preset.label,
                          tag: preset.group === 'domestic' ? t('models.groupDomestic') : t('models.groupGeneral'),
                        }
                      })}
                    />
                  </label>
                </section>
              </fieldset>

                <section className="space-y-4 rounded-2xl border border-border/60 bg-muted/20 p-4">
                  <div className="flex items-center justify-between gap-3 text-sm font-medium text-foreground">
                    <span className="inline-flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-primary" />
                      {t('models.credentials')}
                    </span>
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
                      {t('models.test')}
                    </button>
                  </div>
                  <fieldset disabled={locked} className="space-y-4 disabled:opacity-80">
                  <label className="block space-y-2 text-sm">
                    <FieldLabel hint={t('models.baseUrlHint')}>{t('models.baseUrl')}</FieldLabel>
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
                    <div className="space-y-2 text-sm">
                      <FieldLabel hint={t('models.modelHint')}>{t('models.model')}</FieldLabel>
                      {availableModels.length > 0 ? (
                        <FieldGlideSelect
                          ariaLabel={t('models.model')}
                          value={form.model}
                          placeholder={t('models.chooseModel')}
                          onChange={applyModel}
                          options={[
                            { value: '', label: t('models.chooseModel') },
                            ...modelChoices.map((name) => ({ value: name, label: name })),
                          ]}
                        />
                      ) : (
                        <input
                          value={form.model}
                          onChange={(e) => applyModel(e.target.value)}
                          className={inputClassName('font-mono text-xs sm:text-sm')}
                          placeholder={t('models.modelPlaceholder')}
                        />
                      )}
                      {!locked ? (
                        <button
                          type="button"
                          disabled={!editingId || modelsMutation.isPending}
                          onClick={() => modelsMutation.mutate()}
                          className={btnGhost}
                        >
                          {modelsMutation.isPending ? (
                            <span className="inline-flex items-center gap-2">
                              <Loader2 className="h-4 w-4 animate-spin" />
                              {t('models.reading')}
                            </span>
                          ) : (
                            t('models.loadModels')
                          )}
                        </button>
                      ) : null}
                    </div>
                    <div className="space-y-2 text-sm">
                      <FieldLabel hint={locked ? t('models.apiKeyLockedHint') : t('models.apiKeyHint')}>
                        {t('models.apiKey')}
                      </FieldLabel>
                      {isEditingExisting && form.api_key && !replacingKey ? (
                        <div className="space-y-2">
                          <KeyReveal
                            value={form.api_key}
                            label={t('models.apiKey')}
                            mode="hold"
                            hideAfter={5000}
                            copyable={!locked}
                            disabled={locked}
                            width={560}
                            copiedLabel={t('models.keyCopied')}
                            copyFailedLabel={t('models.keyCopyFailed')}
                            hideLabel={t('models.hideKey')}
                            holdLabel={t('models.holdKey')}
                            revealLabel={t('models.revealKey')}
                            copyLabel={t('models.copyKeyPrefix')}
                          />
                          {!locked ? (
                            <button
                              type="button"
                              className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                              onClick={() => setReplacingKey(true)}
                            >
                              {t('models.replaceKey')}
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={form.api_key}
                          onChange={(e) => set('api_key', e.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={locked ? t('models.apiKeyLockedPlaceholder') : 'sk-...'}
                          className={inputClassName('font-mono text-xs sm:text-sm')}
                        />
                      )}
                    </div>
                  </div>
                  </fieldset>
                </section>

              <fieldset disabled={locked} className="space-y-5 disabled:opacity-80">
                <section className="grid gap-4 sm:grid-cols-3">
                  <label className="space-y-2 text-sm">
                    <FieldLabel>{t('models.timeout')}</FieldLabel>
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
                          ? t('models.temperatureFixed')
                          : undefined
                      }
                    >
                      {t('models.temperature')}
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
                    <FieldLabel>{t('models.maxTokens')}</FieldLabel>
                    <input
                      type="number"
                      min={256}
                      value={form.max_tokens}
                      onChange={(e) => set('max_tokens', Number(e.target.value))}
                      className={inputClassName()}
                    />
                  </label>
                </section>

                <div className="flex flex-wrap items-center justify-between gap-3">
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
                    {t('models.enabled')}
                  </label>
                  {!locked ? (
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
                      {t('models.save')}
                    </button>
                  ) : null}
                </div>
              </fieldset>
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

          </motion.form>
        </AnimatePresence>
        </motion.div>
      </div>
    </div>
    </MotionConfig>
  )
}
