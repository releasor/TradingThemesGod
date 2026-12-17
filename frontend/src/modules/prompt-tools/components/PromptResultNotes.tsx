import { btnGhost } from '@/modules/prompt-tools/ui'
import {
  findChangeNotes,
  reviewDesign,
  type ChangeNote,
  type DesignReviewItem,
} from '@/modules/prompt-tools/domain/promptScope'

function NoteList({ title, lines }: { title: string; lines: Array<{ key: string; text: string }> }) {
  if (!lines.length) return null
  return (
    <div className="space-y-1.5 rounded-xl border border-border bg-muted/30 p-3" data-testid="prompt-result-notes">
      <p className="text-sm font-medium">{title}</p>
      <ul className="space-y-1">
        {lines.map((line) => (
          <li key={line.key} className="text-xs leading-5 text-muted-foreground">
            {line.text}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function PromptChangeNotes({
  source,
  result,
  onFillIterate,
}: {
  source: string
  result: string
  onFillIterate?: (text: string) => void
}) {
  const notes: ChangeNote[] = findChangeNotes(source, result)
  if (!notes.length) return null
  const gaps = notes.filter((note) => note.gap).map((note) => note.to)
  return (
    <div className="space-y-2">
      <NoteList
        title="改动说明"
        lines={notes.map((note, index) => ({
          key: `${note.from}-${index}`,
          text: `原稿「${note.from}」→ 优化后「${note.to}」→ ${note.why}`,
        }))}
      />
      {gaps.length > 0 && onFillIterate ? (
        <button type="button" className={btnGhost} onClick={() => onFillIterate(gaps.join('；'))}>
          补进迭代指令
        </button>
      ) : null}
    </div>
  )
}

export function PromptDesignReview({
  goal,
  notes,
  result,
  onRemember,
}: {
  goal: string
  notes: string
  result: string
  onRemember?: (text: string) => void
}) {
  const items: DesignReviewItem[] = reviewDesign(goal, notes, result)
  if (!items.length) return null
  const open = items.filter((item) => item.detail.startsWith('结果里还'))
  return (
    <div className="space-y-2">
      <NoteList
        title="评审"
        lines={items.map((item) => ({
          key: item.id,
          text: `${item.title}：${item.detail}`,
        }))}
      />
      {open.length > 0 && onRemember ? (
        <button
          type="button"
          className={btnGhost}
          onClick={() => onRemember(open.map((item) => item.detail).join('；'))}
        >
          记到补充约束
        </button>
      ) : null}
    </div>
  )
}
