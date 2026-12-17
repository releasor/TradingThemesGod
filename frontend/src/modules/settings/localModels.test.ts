import { describe, expect, it, vi } from 'vitest'

import {
  loadLocalAgentConfigs,
  LocalConfigMiss,
  readAgentConfigFiles,
  readAgentConfigs,
  saveImportedProvider,
} from './localModels'

describe('agent config import', () => {
  it('reads the model Claude Code already saved', () => {
    expect(
      readAgentConfigs({
        name: 'settings.json',
        text: JSON.stringify({
          env: {
            ANTHROPIC_BASE_URL: 'https://example.test/anthropic',
            ANTHROPIC_MODEL: 'gpt-6.1-sol',
            ANTHROPIC_AUTH_TOKEN: 'sk-test',
          },
        }),
      })
    ).toEqual([
      {
        name: 'Claude',
        protocol: 'anthropic',
        baseUrl: 'https://example.test/anthropic',
        model: 'gpt-6.1-sol',
        apiKey: 'sk-test',
      },
    ])
  })

  it('reads the selected Codex provider and ignores the other one', () => {
    const text = `
model_provider = "custom"
model = "gpt-6.2-sol"
[model_providers.custom]
base_url = "https://ai.example/v1"
wire_api = "responses"
experimental_bearer_token = "sk-codex"
[model_providers.other]
base_url = "http://127.0.0.1:1/v1"
`
    expect(readAgentConfigs({ name: 'config.toml', text })).toEqual([
      {
        name: 'Codex',
        protocol: 'openai_compatible',
        baseUrl: 'https://ai.example/v1',
        model: 'gpt-6.2-sol',
        apiKey: 'sk-codex',
      },
    ])
  })

  it('reads Gemini, Pi, and Cline from their own config files', () => {
    expect(
      readAgentConfigFiles([
        { name: 'gemini.env', text: 'GEMINI_MODEL=gemini-4\nGOOGLE_GEMINI_BASE_URL=https://gemini.example\nGEMINI_API_KEY=sk-g' },
        {
          name: 'pi-settings.json',
          text: JSON.stringify({ defaultProvider: 'magpie', defaultModel: 'kiro/auto' }),
        },
        {
          name: 'pi-models.json',
          text: JSON.stringify({
            providers: {
              magpie: { name: 'magpie', api: 'openai-completions', baseUrl: 'http://127.0.0.1:3425/v1', apiKey: 'local', models: [{ id: 'group/cheap-first' }, { id: 'kiro/auto' }] },
              xem: { name: 'xem', api: 'openai-completions', baseUrl: 'https://ai.example/v1', apiKey: 'sk-x', models: [{ id: 'gpt-6-sol' }] },
            },
          }),
        },
        {
          name: 'cline-providers.json',
          text: JSON.stringify({
            providers: {
              moonshot: { settings: { model: 'kimi-k3', apiKey: 'sk-k' } },
              cline: { settings: { model: 'openai/gpt-5.5' } },
            },
          }),
        },
      ])
    ).toEqual([
      { name: 'Gemini', protocol: 'gemini', baseUrl: 'https://gemini.example', model: 'gemini-4', apiKey: 'sk-g' },
      { name: 'Pi · magpie', protocol: 'openai_compatible', baseUrl: 'http://127.0.0.1:3425/v1', model: 'kiro/auto', apiKey: 'local' },
      { name: 'Pi · xem', protocol: 'openai_compatible', baseUrl: 'https://ai.example/v1', model: 'gpt-6-sol', apiKey: 'sk-x' },
      { name: 'Cline · Moonshot', protocol: 'openai_compatible', baseUrl: 'https://api.moonshot.cn/v1', model: 'kimi-k3', apiKey: 'sk-k' },
    ])
  })

  it('saves an imported provider without probing the connection', async () => {
    const item = {
      name: 'Claude',
      protocol: 'anthropic' as const,
      baseUrl: 'https://example.test',
      model: 'm',
      apiKey: 'sk-test',
    }
    const save = vi.fn(async (input: { enabled: boolean }) => ({ id: 7, enabled: input.enabled }))
    await expect(saveImportedProvider(item, undefined, true, { save })).resolves.toEqual({
      id: 7,
      enabled: true,
    })
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0].enabled).toBe(true)
    expect(save.mock.calls[0][0].is_default).toBe(true)
  })

  it('reads the default local config files and fails when none are found', async () => {
    const text = '{"env":{"ANTHROPIC_BASE_URL":"https://example.test","ANTHROPIC_MODEL":"m"}}'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ files: [{ name: 'settings.json', text }] }),
      }))
    )
    await expect(loadLocalAgentConfigs()).resolves.toEqual([{ name: 'settings.json', text }])

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ files: [] }) })))
    await expect(loadLocalAgentConfigs()).rejects.toBeInstanceOf(LocalConfigMiss)
    vi.unstubAllGlobals()
  })

  it('skips a file that has no address or model', () => {
    expect(
      readAgentConfigs({
        name: 'settings.json',
        text: JSON.stringify({ env: { ANTHROPIC_API_KEY: 'sk-only' } }),
      })
    ).toEqual([])
  })
})
