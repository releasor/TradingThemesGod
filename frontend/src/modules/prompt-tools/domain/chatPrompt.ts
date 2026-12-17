const PROMPT_START = '<<<PROMPT>>>'
const PROMPT_END = '<<<END>>>'

export const CONFIRM_GENERATE_MESSAGE = '没有要补充的，请确认生成提示词。'

/** 取出已经收尾的提示词。流式输出还没写完结束标记时返回 null。 */
export function completeGeneratedPrompt(text: string): string | null {
  const start = text.indexOf(PROMPT_START)
  const end = text.indexOf(PROMPT_END)
  if (start < 0 || end < start) return null
  const body = text.slice(start + PROMPT_START.length, end).trim()
  return body || null
}

/** 聊天里不展示协议标记。生成完成后只留下提示词正文。 */
export function displayChatText(text: string): string {
  const start = text.indexOf(PROMPT_START)
  if (start < 0) return text
  const before = text.slice(0, start).trim()
  const end = text.indexOf(PROMPT_END)
  const raw = text.slice(start + PROMPT_START.length, end < 0 ? undefined : end)
  const body = raw.replace(PROMPT_END, '').trim()
  if (!body) return before
  return before ? `${before}\n\n${body}` : body
}
