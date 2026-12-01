import type { ModelProtocol, ModelProviderInput } from '@/api/model-provider'

export type AgentConfig = {
  name: string
  protocol: ModelProtocol
  baseUrl: string
  model: string
  apiKey: string
}

export type ConfigFile = { name: string; text: string }

/** Save disabled, test, and enable only when the connection succeeds. */
export async function verifyImportedProvider(
  item: AgentConfig,
  existingId: number | undefined,
  keepDefault: boolean,
  deps: {
    save: (input: ModelProviderInput, id?: number) => Promise<{ id: number }>
    test: (id: number) => Promise<unknown>
  }
): Promise<{ id: number; enabled: boolean }> {
  const input = (enabled: boolean, isDefault: boolean): ModelProviderInput => ({
    name: item.name,
    protocol: item.protocol,
    base_url: item.baseUrl,
    api_key: item.apiKey,
    model: item.model,
    custom_headers: {},
    timeout_seconds: 120,
    temperature: 0.1,
    max_tokens: 8192,
    enabled,
    is_default: isDefault,
  })
  const saved = await deps.save(input(false, false), existingId)
  try {
    await deps.test(saved.id)
  } catch {
    return { id: saved.id, enabled: false }
  }
  await deps.save(input(true, keepDefault), saved.id)
  return { id: saved.id, enabled: true }
}

/** Read the model config another local agent already saved. */
export function readAgentConfigs(file: ConfigFile): AgentConfig[] {
  const name = file.name.toLowerCase()
  if (name.endsWith('.toml')) return unique(readCodexToml(file.text, 'Codex'))
  try {
    return unique(readJsonConfig(JSON.parse(file.text) as unknown))
  } catch {
    return []
  }
}

const LOCAL_AGENT_CONFIGS = 'http://127.0.0.1:17321/agent-configs'

const CLINE_ENDPOINTS: Record<string, { label: string; protocol: ModelProtocol; baseUrl: string }> = {
  gemini: {
    label: 'Cline · Gemini',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
  },
  moonshot: {
    label: 'Cline · Moonshot',
    protocol: 'openai_compatible',
    baseUrl: 'https://api.moonshot.cn/v1',
  },
}

/** Ask the local reader for the agent config files on this machine. */
export async function loadLocalAgentConfigs(fetchImpl: typeof fetch = fetch): Promise<ConfigFile[]> {
  let response: Response
  try {
    response = await fetchImpl(LOCAL_AGENT_CONFIGS, { signal: AbortSignal.timeout(2000) })
  } catch {
    throw new Error('没有连上本机的配置读取服务')
  }
  if (!response.ok) throw new Error('没有连上本机的配置读取服务')
  const data = (await response.json()) as { files?: ConfigFile[] }
  return data.files ?? []
}

export function readAgentConfigFiles(files: ConfigFile[]): AgentConfig[] {
  const byName = new Map(files.map((file) => [file.name, file.text]))
  const found = files
    .filter((file) => !['gemini.env', 'pi-settings.json', 'pi-models.json', 'cline-providers.json'].includes(file.name))
    .flatMap((file) => readAgentConfigs(file))
  const gemini = byName.get('gemini.env')
  if (gemini) found.push(...readGeminiEnv(gemini))
  const piSettings = byName.get('pi-settings.json')
  const piModels = byName.get('pi-models.json')
  if (piSettings && piModels) found.push(...readPi(piSettings, piModels))
  const cline = byName.get('cline-providers.json')
  if (cline) found.push(...readCline(cline))
  return unique(found)
}

function readGeminiEnv(text: string): AgentConfig[] {
  const env: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue
    const [key, ...rest] = trimmed.split('=')
    env[key.trim()] = rest.join('=').trim().replace(/^['"]|['"]$/g, '')
  }
  return readJsonConfig({ env })
}

function readPi(settingsText: string, modelsText: string): AgentConfig[] {
  const settings = JSON.parse(settingsText) as { defaultProvider?: string; defaultModel?: string }
  const body = JSON.parse(modelsText) as { providers?: Record<string, Record<string, unknown>> }
  return Object.entries(body.providers ?? {}).flatMap(([id, provider]) => {
    const models = Array.isArray(provider.models) ? provider.models : []
    const ids = models.map((item) => {
      const model = item as { id?: string; name?: string }
      return stringOf(model.id) || stringOf(model.name)
    })
    const selected =
      id === settings.defaultProvider && settings.defaultModel && ids.includes(settings.defaultModel)
        ? settings.defaultModel
        : ids[0]
    return [
      row(
        `Pi · ${stringOf(provider.name) || id}`,
        protocolFor(stringOf(provider.api), stringOf(provider.baseUrl)),
        stringOf(provider.baseUrl),
        selected ?? '',
        stringOf(provider.apiKey)
      ),
    ].filter(isUsable)
  })
}

function readCline(text: string): AgentConfig[] {
  const body = JSON.parse(text) as { providers?: Record<string, { settings?: Record<string, unknown> }> }
  return Object.entries(body.providers ?? {}).flatMap(([id, provider]) => {
    const endpoint = CLINE_ENDPOINTS[id]
    const settings = provider.settings ?? {}
    if (!endpoint) return []
    return [
      row(endpoint.label, endpoint.protocol, endpoint.baseUrl, stringOf(settings.model), stringOf(settings.apiKey)),
    ].filter(isUsable)
  })
}

function readJsonConfig(body: unknown): AgentConfig[] {
  if (!body || typeof body !== 'object') return []
  const record = body as Record<string, unknown>
  const env = asRecord(record.env)

  const anthropicUrl = stringOf(env.ANTHROPIC_BASE_URL)
  if (anthropicUrl) {
    return [
      row(
        'Claude',
        'anthropic',
        anthropicUrl,
        stringOf(env.ANTHROPIC_MODEL) ||
          stringOf(env.ANTHROPIC_DEFAULT_OPUS_MODEL) ||
          stringOf(env.ANTHROPIC_DEFAULT_SONNET_MODEL),
        stringOf(env.ANTHROPIC_AUTH_TOKEN) || stringOf(env.ANTHROPIC_API_KEY)
      ),
    ].filter(isUsable)
  }

  const geminiUrl = stringOf(env.GOOGLE_GEMINI_BASE_URL) || stringOf(env.GEMINI_BASE_URL)
  if (geminiUrl || stringOf(env.GEMINI_API_KEY)) {
    return [row('Gemini', 'gemini', geminiUrl, stringOf(env.GEMINI_MODEL), stringOf(env.GEMINI_API_KEY))].filter(
      isUsable
    )
  }

  if (typeof record.config === 'string') {
    const auth = asRecord(record.auth)
    return readCodexToml(record.config, 'Codex', stringOf(auth.OPENAI_API_KEY))
  }

  const options = asRecord(record.options)
  const baseUrl =
    stringOf(record.baseUrl) || stringOf(record.baseURL) || stringOf(options.baseURL) || stringOf(options.baseUrl)
  if (!baseUrl) return []
  const api = stringOf(record.api)
  return [
    row(
      stringOf(record.name) || 'Agent',
      protocolFor(api, baseUrl),
      baseUrl,
      firstModel(record.models),
      stringOf(record.apiKey) || stringOf(options.apiKey)
    ),
  ].filter(isUsable)
}

function readCodexToml(text: string, label: string, apiKey = ''): AgentConfig[] {
  const head = text.split('[')[0] ?? ''
  const model = tomlValue(head, 'model')
  const providerId = tomlValue(head, 'model_provider')
  const section = providerId ? sectionBody(text, `model_providers.${providerId}`) : ''
  const baseUrl = tomlValue(section, 'base_url') || tomlValue(text, 'base_url')
  const key = apiKey || tomlValue(section, 'experimental_bearer_token')
  return [row(label, protocolFor(tomlValue(section, 'wire_api'), baseUrl), baseUrl, model, key)].filter(isUsable)
}

function protocolFor(api: string, baseUrl: string): ModelProtocol {
  const hint = `${api} ${baseUrl}`.toLowerCase()
  if (hint.includes('anthropic')) return 'anthropic'
  if (hint.includes('gemini') && !hint.includes('/v1')) return 'gemini'
  return 'openai_compatible'
}

function firstModel(models: unknown): string {
  if (Array.isArray(models)) {
    const first = models[0] as { id?: string; name?: string } | undefined
    return stringOf(first?.id) || stringOf(first?.name)
  }
  if (models && typeof models === 'object') return Object.keys(models)[0] ?? ''
  return ''
}

function row(name: string, protocol: ModelProtocol, baseUrl: string, model: string, apiKey: string): AgentConfig {
  return {
    name: name.slice(0, 100),
    protocol,
    baseUrl: baseUrl.trim(),
    model: model.trim().slice(0, 200),
    apiKey: apiKey.trim(),
  }
}

function isUsable(item: AgentConfig): boolean {
  return Boolean(item.baseUrl && item.model)
}

function sectionBody(text: string, header: string): string {
  const lines = text.split(/\r?\n/)
  let on = false
  const out: string[] = []
  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed.startsWith('[')) {
      on = trimmed === `[${header}]`
      continue
    }
    if (on) out.push(line)
  }
  return out.join('\n')
}

function tomlValue(text: string, key: string): string {
  const match = text.match(new RegExp(`^${key}\\s*=\\s*(.+)$`, 'm'))
  if (!match) return ''
  return match[1].trim().replace(/^['"]|['"]$/g, '')
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function stringOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function unique(items: AgentConfig[]): AgentConfig[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    const key = `${item.name} ${item.baseUrl.replace(/\/+$/, '')} ${item.model}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
