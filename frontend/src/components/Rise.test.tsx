import { describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'

import { Rise } from './Rise'

describe('Rise', () => {
  it('reveals after the block intersects', () => {
    let notify: IntersectionObserverCallback = () => {}
    class FakeObserver {
      constructor(callback: IntersectionObserverCallback) {
        notify = callback
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('IntersectionObserver', FakeObserver)
    vi.stubGlobal('matchMedia', () => ({ matches: false }))

    render(
      <Rise>
        <p>内容</p>
      </Rise>
    )
    const block = screen.getByText('内容').parentElement
    expect(block).not.toHaveClass('apple-rise')
    act(() => {
      notify([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)
    })
    expect(block).toHaveClass('apple-rise')
    vi.unstubAllGlobals()
  })
})