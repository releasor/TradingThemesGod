import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { OptimizePage } from './OptimizePage'
import { useAuthStore } from '@/stores/auth'
import {
  getOptimizeRun,
  listOptimizeRuns,
  optimizePromptStream,
} from '@/features/prompt-workbench/api/optimize'

vi.mock('@/api/model-provider', () => ({
  fetchModelProviders: async () => [
    { id: 1, name: 'test', enabled: true, is_default: true },
  ],
}))

vi.mock('@/App', () => ({
  useToastContext: () => ({
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  }),
}))

vi.mock('@/features/prompt-workbench/api/optimize', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/prompt-workbench/api/optimize')>()
  return {
    ...actual,
    optimizePromptStream: vi.fn(),
    iteratePromptStream: vi.fn(),
    dualTestPrompts: vi.fn(),
    listOptimizeRuns: vi.fn(),
    getOptimizeRun: vi.fn(),
  }
})

vi.mock('@/features/prompt-workbench/api/library', () => ({
  createPromptItem: vi.fn(),
}))

vi.mock('@/features/prompt-workbench/stores/modelSelection', () => ({
  usePromptModelSelection: (sel: (s: { providerId: number }) => unknown) =>
    sel({ providerId: 1 }),
}))

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <OptimizePage />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe('OptimizePage UX', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ token: 'test-token', user: null })
  })

  it('shows samples and exposes result actions', async () => {
    const user = userEvent.setup()
    renderPage()

    expect(screen.getByRole('button', { name: '发布邮件' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '发布邮件' }))
    expect(screen.getByLabelText('原始 Prompt')).toHaveValue(
      '为即将上线的协作工具写一封产品发布邮件。说明它解决什么问题、适合谁用，并给出明确的行动号召。语气清楚，不超过 250 字。'
    )

    expect(screen.getByRole('button', { name: '复制' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '存库' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '用作原文继续' })).toBeDisabled()
  })

  it('shows goal chips in smart mode and framework description when switched', async () => {
    const user = userEvent.setup()
    renderPage()

    expect(screen.getAllByRole('button', { name: '更短' }).length).toBeGreaterThanOrEqual(1)
    await user.click(screen.getByRole('button', { name: 'CRISPE' }))
    expect(screen.getByText(/Capacity\/Role|明确角色/)).toBeInTheDocument()
    expect(screen.queryByTestId('extra-goal-field')).not.toBeInTheDocument()
  })

  it('shows result loading animation while waiting for first stream token', async () => {
    const user = userEvent.setup()
    let release!: (value: { result: string; run_id: number | null }) => void
    const gate = new Promise<{ result: string; run_id: number | null }>((resolve) => {
      release = resolve
    })
    vi.mocked(optimizePromptStream).mockImplementation(async (_input, onEvent) => {
      onEvent({ type: 'start' })
      const res = await gate
      onEvent({ type: 'done', result: res.result, run_id: res.run_id })
      return res
    })

    renderPage()
    await user.click(screen.getByRole('button', { name: '发布邮件' }))
    await user.click(screen.getByRole('button', { name: '运行优化' }))

    const loading = await screen.findByTestId('optimize-result-loading')
    expect(loading).toBeInTheDocument()
    expect(loading).toHaveTextContent(/等待模型|已连接后端|正在连接|思考中|生成中/)

    release({ result: '优化完成的 Prompt', run_id: 9 })
    await waitFor(() => {
      expect(screen.queryByTestId('optimize-result-loading')).not.toBeInTheDocument()
    })
    expect(screen.getByLabelText('优化结果')).toHaveValue('优化完成的 Prompt')
  })

  it('hides extra goal chips when a named framework is selected', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'CO-STAR' }))
    expect(screen.queryByTestId('extra-goal-field')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Smart' }))
    expect(screen.getByTestId('extra-goal-field')).toBeInTheDocument()
  })

  it('toggles markdown preview for optimize result', async () => {
    const user = userEvent.setup()
    vi.mocked(optimizePromptStream).mockImplementation(async (_input, onEvent) => {
      onEvent({ type: 'start' })
      onEvent({ type: 'delta', text: '# 标题\n\n- 条目' })
      onEvent({ type: 'done', result: '# 标题\n\n- 条目', run_id: 3 })
      return { result: '# 标题\n\n- 条目', run_id: 3 }
    })

    renderPage()
    await user.click(screen.getByRole('button', { name: '发布邮件' }))
    await user.click(screen.getByRole('button', { name: '运行优化' }))

    await waitFor(() => {
      expect(screen.getByLabelText('优化结果')).toHaveValue('# 标题\n\n- 条目')
    })

    await user.click(screen.getByTestId('optimize-view-preview'))
    expect(screen.getByTestId('prompt-markdown-preview')).toBeInTheDocument()
    expect(screen.getByTestId('prompt-markdown-preview')).toHaveTextContent('标题')
    expect(screen.queryByLabelText('优化结果')).not.toBeInTheDocument()

    await user.click(screen.getByTestId('optimize-view-edit'))
    expect(screen.getByLabelText('优化结果')).toBeInTheDocument()
  })

  it('loads run history and applies a past run', async () => {
    const user = userEvent.setup()
    vi.mocked(listOptimizeRuns).mockResolvedValue([
      {
        id: 42,
        source: '历史原文',
        result: '历史结果 Prompt',
        mode: 'smart',
        framework: null,
        extra_goal: null,
        version_count: 1,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-02T00:00:00Z',
      },
    ])
    vi.mocked(getOptimizeRun).mockResolvedValue({
      id: 42,
      source: '历史原文',
      result: '历史结果 Prompt',
      mode: 'smart',
      framework: null,
      extra_goal: null,
      versions: [{ result: '历史结果 Prompt' }],
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-02T00:00:00Z',
    })

    renderPage()
    await user.click(screen.getByTestId('optimize-history-toggle'))
    expect(await screen.findByTestId('optimize-history-panel')).toBeInTheDocument()
    expect(listOptimizeRuns).toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: /历史结果 Prompt/ }))
    await waitFor(() => {
      expect(screen.getByLabelText('原始 Prompt')).toHaveValue('历史原文')
    })
    expect(screen.getByLabelText('优化结果')).toHaveValue('历史结果 Prompt')
    expect(getOptimizeRun).toHaveBeenCalledWith(42)
  })
})
