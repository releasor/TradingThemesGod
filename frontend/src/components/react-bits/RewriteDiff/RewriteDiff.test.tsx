import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import RewriteDiff from './RewriteDiff'

describe('RewriteDiff', () => {
  it('accepts the current word change and writes the merged text', async () => {
    const onComplete = vi.fn()
    render(
      <RewriteDiff
        original="周五开会"
        suggestion="周四开会"
        acceptLabel="接受"
        rejectLabel="拒绝"
        replaceLabel={(before, after) => `把「${before}」换成「${after}」`}
        onComplete={onComplete}
      />
    )

    expect(screen.getByRole('button', { name: '把「五」换成「四」' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '接受' }))
    expect(onComplete).toHaveBeenCalledWith('周四开会')
  })
})
