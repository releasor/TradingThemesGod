import { describe, expect, it } from 'vitest'

import { findChangeNotes, findPromptBlockers, isVagueDecision, reviewDesign } from './promptScope'

describe('findPromptBlockers', () => {
  it('leaves a short clear draft alone', () => {
    expect(findPromptBlockers('把登录失败提示改成中文')).toEqual([])
  })

  it('asks when the draft both deletes and keeps something', () => {
    const blockers = findPromptBlockers('删掉旧字段，但要保留旧客户端兼容')
    expect(blockers.map((item) => item.id)).toContain('keep-or-cut')
    expect(blockers.length).toBeLessThanOrEqual(3)
  })

  it('asks when a short line only points at 这个', () => {
    const blockers = findPromptBlockers('优化这个')
    expect(blockers.some((item) => item.id === 'referent')).toBe(true)
    expect(blockers[0]?.options).toHaveLength(2)
  })
})

describe('isVagueDecision', () => {
  it('flags a non-answer', () => {
    expect(isVagueDecision('都可以')).toBe(true)
    expect(isVagueDecision('以保留为准，只删明确点名的部分')).toBe(false)
  })
})

describe('findChangeNotes', () => {
  it('explains a longer structured result and leftover forks', () => {
    const notes = findChangeNotes('改登录提示', '【目标】\n把失败提示写成中文，或者保留英文。'.padEnd(80, '。'))
    expect(notes.some((note) => note.to === '结果按小节分开')).toBe(true)
    expect(notes.some((note) => note.gap)).toBe(true)
  })

  it('stays quiet when the text did not change', () => {
    expect(findChangeNotes('同一段', '同一段')).toEqual([])
  })
})

describe('reviewDesign', () => {
  it('marks a goal phrase missing from the result', () => {
    const items = reviewDesign('登录失败提示', '', '请输出英文错误码')
    expect(items.some((item) => item.detail.includes('登录失败提示'))).toBe(true)
  })

  it('says nothing else is required when the result carries the goal', () => {
    const items = reviewDesign('登录失败提示', '已确认：只要短结论', '登录失败提示。只要短结论。')
    expect(items.some((item) => item.detail === '当前无需整改。')).toBe(true)
  })
})
