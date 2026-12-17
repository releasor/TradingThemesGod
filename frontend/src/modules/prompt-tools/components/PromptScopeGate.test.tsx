import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { PromptScopeGate } from './PromptScopeGate'

describe('PromptScopeGate', () => {
  it('confirms the selected option', async () => {
    const onConfirm = vi.fn()
    render(
      <PromptScopeGate
        text="删掉旧字段，但要保留旧客户端兼容"
        dismissed={false}
        onDismiss={() => {}}
        onConfirm={onConfirm}
      />,
    )
    await userEvent.click(screen.getByRole('radio', { name: '以保留为准，只删明确点名的部分' }))
    await userEvent.click(screen.getByRole('button', { name: '按这个继续' }))
    expect(onConfirm).toHaveBeenCalledWith('以保留为准，只删明确点名的部分')
  })

  it('asks for a hard constraint when the answer is vague', async () => {
    const onConfirm = vi.fn()
    render(
      <PromptScopeGate
        text="删掉旧字段，但要保留旧客户端兼容"
        dismissed={false}
        onDismiss={() => {}}
        onConfirm={onConfirm}
      />,
    )
    await userEvent.type(screen.getByLabelText('澄清决定'), '都可以')
    await userEvent.click(screen.getByRole('button', { name: '按这个继续' }))
    expect(screen.getByTestId('prompt-scope-pushback')).toBeTruthy()
    expect(onConfirm).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('radio', { name: '宁可留着旧内容' }))
    await userEvent.click(screen.getByRole('button', { name: '按这个继续' }))
    expect(onConfirm).toHaveBeenCalledWith('宁可留着旧内容')
  })
})
