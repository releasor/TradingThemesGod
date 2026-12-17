import { describe, expect, it } from 'vitest'

import { nextProviderAfterDelete } from './ModelSettings'

describe('nextProviderAfterDelete', () => {
  const providers = [{ id: 1 }, { id: 2 }, { id: 3 }]

  it('selects the following provider', () => {
    expect(nextProviderAfterDelete(providers, 1)?.id).toBe(2)
    expect(nextProviderAfterDelete(providers, 2)?.id).toBe(3)
  })

  it('selects the previous provider when the last one is deleted', () => {
    expect(nextProviderAfterDelete(providers, 3)?.id).toBe(2)
  })

  it('returns null when nothing remains', () => {
    expect(nextProviderAfterDelete([{ id: 4 }], 4)).toBeNull()
  })
})
