export type PromptBlocker = {
  id: string
  question: string
  detail: string
  options: [string, string]
  pushback: string
  pushOptions: [string, string]
}

const PAIRS: Array<{
  id: string
  left: RegExp
  right: RegExp
  question: string
  detail: string
  options: [string, string]
  pushback: string
  pushOptions: [string, string]
}> = [
  {
    id: 'keep-or-cut',
    left: /删|去掉|移除/,
    right: /保留|不能改|不要破坏|兼容/,
    question: '删掉的部分，和必须保留的部分，以哪边为准？',
    detail: '同时要求删除和保留，猜错会改掉不该动的内容。',
    options: ['以保留为准，只删明确点名的部分', '以删除为准，兼容另写说明'],
    pushback: '删旧内容时旧用法会坏，保留兼容时旧内容还在。这次哪边是硬约束？',
    pushOptions: ['宁可留着旧内容', '宁可断开旧用法'],
  },
  {
    id: 'short-or-full',
    left: /简短|精简|一句话|越短越好/,
    right: /详细|全面|展开|写完整/,
    question: '结果要短，还是要把步骤写完整？',
    detail: '简短和详细会得到两种结构。',
    options: ['只要短结论，步骤不展开', '把步骤写完整'],
    pushback: '短结论装不下完整步骤。这次结果以哪边为准？',
    pushOptions: ['只要短结论', '步骤写完整'],
  },
  {
    id: 'all-or-some',
    left: /全部|所有|每一个/,
    right: /只要|仅限|只保留|只看/,
    question: '范围是全部，还是只处理点名的那一部分？',
    detail: '全部和只要会改变覆盖面。',
    options: ['处理全部', '只处理点名的那一部分'],
    pushback: '全部和只要不能同时当范围。这次覆盖哪一边？',
    pushOptions: ['覆盖全部', '只覆盖点名的部分'],
  },
  {
    id: 'position',
    left: /通用|什么都能|各种场景/,
    right: /专用|只给|某一个|垂直|这个场景/,
    question: '这条要做成通用指令，还是只服务这一个场景？',
    detail: '通用和专用会写出不同的边界。',
    options: ['只服务这一个场景', '做成可复用的通用指令'],
    pushback: '通用指令兜不住单个场景的例外。这次守哪边？',
    pushOptions: ['只守这一个场景', '守通用，例外另写'],
  },
]

const FORK: Omit<PromptBlocker, 'id'> = {
  question: '「或者 / 还是」两边，按哪一个来写？',
  detail: '两种做法会写出不同的提示词。',
  options: ['只按「或者」前面的做法', '只按「或者」后面的做法'],
  pushback: '两种做法不能并成一条。这次用哪一种？',
  pushOptions: ['用前面的做法', '用后面的做法'],
}

const REFERENT: Omit<PromptBlocker, 'id'> = {
  question: '这里的「这个」具体指哪一段？',
  detail: '指代还不清楚，直接写会改错对象。',
  options: ['指当前输入框里的原文', '我在下面写明具体对象'],
  pushback: '不写明对象就会改错段落。这次指哪一段？',
  pushOptions: ['就是当前原文', '我改口写明对象'],
}

/** Only forks that would change the prompt structure. A short, clear draft is not a blocker. */
export function findPromptBlockers(text: string): PromptBlocker[] {
  const source = text.trim()
  if (!source) return []
  const found: PromptBlocker[] = []
  for (const pair of PAIRS) {
    if (pair.left.test(source) && pair.right.test(source)) {
      found.push({
        id: pair.id,
        question: pair.question,
        detail: pair.detail,
        options: pair.options,
        pushback: pair.pushback,
        pushOptions: pair.pushOptions,
      })
    }
  }
  if ((source.includes('或者') || source.includes('还是')) && source.length >= 12 && found.length < 3) {
    found.push({ id: 'fork', ...FORK })
  }
  const stripped = source.replace(/刚才那个|上面那个|这个|那个/g, '').trim()
  if ((source.includes('这个') || source.includes('那个')) && stripped.length < 8 && source.length < 20 && found.length < 3) {
    found.push({ id: 'referent', ...REFERENT })
  }
  return found.slice(0, 3)
}

const VAGUE = /都可以|看情况|尽量兼顾|都行|随便|你决定|两个都要|都要/

export function isVagueDecision(answer: string): boolean {
  const text = answer.trim()
  if (!text) return false
  return VAGUE.test(text)
}

export type ChangeNote = {
  from: string
  to: string
  why: string
  gap?: boolean
}

export function findResultGaps(text: string): string[] {
  const source = text.trim()
  if (!source) return []
  const gaps: string[] = []
  if (/待补充|待确认|\{\{[^}]+\}\}/.test(source)) gaps.push('还有待补充或占位符')
  if ((source.includes('或者') || source.includes('还是')) && source.length >= 12) gaps.push('还留着「或者 / 还是」')
  return gaps
}

/** 原稿「X」→ 优化后「Y」→ 为什么. Structural only, at most five lines. */
export function findChangeNotes(source: string, result: string): ChangeNote[] {
  const before = source.trim()
  const after = result.trim()
  if (!before || !after || before === after) return []
  const notes: ChangeNote[] = []
  const beforeHeads = /^#{1,3}\s/m.test(before) || /【[^】]{1,16}】/.test(before)
  const afterHeads = /^#{1,3}\s/m.test(after) || /【[^】]{1,16}】/.test(after)
  if (!beforeHeads && afterHeads) {
    notes.push({
      from: '原稿是一整段',
      to: '结果按小节分开',
      why: '执行时可以按段照做',
    })
  }
  if (after.length > before.length * 1.8 && after.length - before.length > 40) {
    notes.push({
      from: '原稿较短',
      to: '补上了步骤和约束',
      why: '缺的执行条件写进了正文',
    })
  } else if (before.length > after.length * 1.4 && before.length - after.length > 40) {
    notes.push({
      from: '原稿更长',
      to: '收成更短的指令',
      why: '重复叙述被收掉',
    })
  }
  for (const gap of findResultGaps(after)) {
    notes.push({
      from: '结果里仍有未决写法',
      to: gap,
      why: '不补会按猜测执行',
      gap: true,
    })
  }
  return notes.slice(0, 5)
}

export type DesignReviewItem = {
  id: string
  title: string
  detail: string
}

export function reviewDesign(goal: string, notes: string, result: string): DesignReviewItem[] {
  const intent = goal.trim()
  const body = result.trim()
  if (!intent || !body) return []
  const items: DesignReviewItem[] = []
  const phrases = intent
    .split(/[，。；、\s]/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2 && part.length <= 12)
    .slice(0, 4)
  const missing = phrases.filter((part) => !body.includes(part))
  items.push(
    missing.length === 0
      ? { id: 'align', title: '设计理念', detail: '目标里的说法都出现在结果里。' }
      : { id: 'align', title: '设计理念', detail: `结果里还没有：${missing.join('、')}` },
  )
  const confirmed = notes
    .split('已确认：')
    .slice(1)
    .map((part) => part.split('；')[0]?.trim() ?? '')
    .filter((part) => part.length >= 2)
  const missed = confirmed.filter((part) => !body.includes(part.slice(0, Math.min(8, part.length))))
  if (confirmed.length > 0) {
    items.push(
      missed.length === 0
        ? { id: 'decision', title: '已确认的决定', detail: '确认内容写进了结果。' }
        : { id: 'decision', title: '已确认的决定', detail: `结果里还看不出：${missed[0]}` },
    )
  }
  const gaps = findResultGaps(body)
  items.push(
    gaps.length > 0
      ? { id: 'guard', title: '未决写法', detail: gaps.join('；') }
      : { id: 'guard', title: '护栏', detail: '结果里没有待补充、占位符或二选一。' },
  )
  const open = items.some(
    (item) => item.detail.startsWith('结果里还') || item.title === '未决写法',
  )
  if (!open) items.push({ id: 'next', title: '下一步', detail: '当前无需整改。' })
  return items
}
