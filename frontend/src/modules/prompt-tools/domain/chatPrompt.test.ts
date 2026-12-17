import { completeGeneratedPrompt, displayChatText } from '@/modules/prompt-tools/domain/chatPrompt'

describe('chat prompt markers', () => {
  it('waits until the end marker before treating the reply as a prompt', () => {
    expect(completeGeneratedPrompt('还有要补充的吗？')).toBeNull()
    expect(completeGeneratedPrompt('<<<PROMPT>>>\n写一封邮件')).toBeNull()
    expect(completeGeneratedPrompt('<<<PROMPT>>>\n写一封邮件\n<<<END>>>')).toBe('写一封邮件')
  })

  it('hides the markers in the thread', () => {
    expect(displayChatText('先问任务')).toBe('先问任务')
    expect(displayChatText('<<<PROMPT>>>\n写一封邮件\n<<<END>>>')).toBe('写一封邮件')
    expect(displayChatText('好，按这个写。\n<<<PROMPT>>>\n写一封邮件\n<<<END>>>')).toBe(
      '好，按这个写。\n\n写一封邮件',
    )
  })
})