import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { VideoPage } from './VideoPage'
import { videoPromptStream } from '@/modules/prompt-tools/api/optimize'

vi.mock('@/App', () => ({
  useToastContext: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
}))

vi.mock('@/modules/prompt-tools/api/optimize', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/modules/prompt-tools/api/optimize')>()
  return { ...actual, videoPromptStream: vi.fn(), iteratePromptStream: vi.fn() }
})

vi.mock('@/modules/prompt-tools/api/projects', () => ({
  suggestPromptMeta: vi.fn(async () => ({ title: '院子', category: '视频', explanation: '' })),
  saveGeneratedPrompt: vi.fn(),
}))

vi.mock('@/modules/prompt-tools/stores/modelSelection', () => ({
  usePromptModelSelection: (sel: (s: { providerId: number }) => unknown) => sel({ providerId: 1 }),
}))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <VideoPage />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe('VideoPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
  })

  it('turns a scene into a structured prompt using the chosen frame', async () => {
    const user = userEvent.setup()
    vi.mocked(videoPromptStream).mockImplementation(async (input, onEvent) => {
      onEvent({ type: 'done', result: '【场景与连续编号】\n【光线】\n【出场人物】' })
      return { result: '【场景与连续编号】\n【光线】\n【出场人物】', run_id: null }
    })
    renderPage()

    await user.type(screen.getByLabelText('剧情或已有提示词'), '两个人在院子里说话')
    const aspect = screen.getByRole('combobox', { name: '画幅' })
    aspect.focus()
    await user.keyboard('{ArrowDown}9{Enter}')
    await user.click(screen.getByRole('button', { name: '生成分镜提示词' }))

    expect(videoPromptStream).toHaveBeenCalledWith(
      expect.objectContaining({
        source: '两个人在院子里说话',
        model: 'seedance-2.5',
        aspect: '9:16',
        resolution: '720p',
        duration_seconds: 15,
      }),
      expect.any(Function),
      expect.any(AbortSignal)
    )
    expect(await screen.findByLabelText('分镜提示词')).toHaveValue(
      '【场景与连续编号】\n【光线】\n【出场人物】'
    )
    expect(screen.getByRole('button', { name: '补镜头' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '存入 Prompt 库' })).toBeInTheDocument()
    await user.click(screen.getByRole('combobox', { name: '分辨率' }))
    expect(screen.getByRole('option', { name: '1080p' })).toBeInTheDocument()
  })

  it('sends an uploaded reference image with the scene', async () => {
    const user = userEvent.setup()
    vi.mocked(videoPromptStream).mockImplementation(async (_input, onEvent) => {
      onEvent({ type: 'done', result: '【导演单】' })
      return { result: '【导演单】', run_id: null }
    })
    renderPage()
    const png = new File([Uint8Array.from([1, 2, 3])], 'yard.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText('参考图'), png)
    expect(await screen.findByRole('img', { name: 'yard.png' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('剧情或已有提示词'), '院子里说话')
    await user.click(screen.getByRole('button', { name: '生成分镜提示词' }))
    expect(videoPromptStream).toHaveBeenCalledWith(
      expect.objectContaining({
        source: '院子里说话',
        images: [expect.stringMatching(/^data:image\/png;base64,/)],
      }),
      expect.any(Function),
      expect.any(AbortSignal)
    )
  })

  it('blocks a duration the selected model cannot generate', async () => {
    const user = userEvent.setup()
    renderPage()
    const modelBox = screen.getByRole('combobox', { name: '目标模型' })
    modelBox.focus()
    await user.keyboard('{ArrowDown}s{Enter}')
    await user.type(screen.getByLabelText('剧情或已有提示词'), '两个人在院子里说话')
    await user.clear(screen.getByLabelText('时长'))
    await user.type(screen.getByLabelText('时长'), '20')
    await user.click(screen.getByRole('button', { name: '生成分镜提示词' }))
    expect(videoPromptStream).not.toHaveBeenCalled()
  })
})
