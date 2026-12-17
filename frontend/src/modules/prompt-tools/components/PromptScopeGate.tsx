import { useEffect, useState } from 'react'

import { btnGhost, btnPrimary, field } from '@/modules/prompt-tools/ui'
import { cn } from '@/lib/utils'

import { findPromptBlockers, isVagueDecision, type PromptBlocker } from '@/modules/prompt-tools/domain/promptScope'

export function PromptScopeGate({
  text,
  dismissed,
  onDismiss,
  onConfirm,
}: {
  text: string
  dismissed: boolean
  onDismiss: () => void
  onConfirm: (answer: string) => void
}) {
  const blockers = dismissed ? [] : findPromptBlockers(text)
  const [picks, setPicks] = useState<Record<string, string>>({})
  const [custom, setCustom] = useState('')
  const [pushback, setPushback] = useState<PromptBlocker | null>(null)
  const [pushPick, setPushPick] = useState('')
  const [pending, setPending] = useState('')
  useEffect(() => {
    setPicks({})
    setCustom('')
    setPushback(null)
    setPushPick('')
    setPending('')
  }, [text])
  if (!blockers.length) return null

  function chosenText() {
    const selected = blockers.map((item) => picks[item.id]).filter(Boolean)
    return [selected.join('；'), custom.trim()].filter(Boolean).join('；')
  }

  function submit() {
    if (pushback) {
      const typed = custom.trim()
      if (pushPick) {
        onConfirm(pushPick)
        return
      }
      if (typed && isVagueDecision(typed)) {
        onConfirm(`作者未决：${pending}`)
        return
      }
      if (typed) {
        onConfirm(typed)
      }
      return
    }
    const answer = chosenText()
    if (!answer) return
    if (isVagueDecision(answer)) {
      setPending(answer)
      setPushback(blockers[0] ?? null)
      setCustom('')
      return
    }
    onConfirm(answer)
  }

  const canSubmit = pushback ? Boolean(pushPick || custom.trim()) : Boolean(chosenText())

  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3" data-testid="prompt-scope">
      <p className="text-sm font-medium">{pushback ? '再定一次硬约束' : '先确认再继续'}</p>
      {pushback ? (
        <fieldset className="space-y-1.5" data-testid="prompt-scope-pushback">
          <legend className="text-xs text-foreground">{pushback.pushback}</legend>
          {pushback.pushOptions.map((option) => (
            <label key={option} className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
              <input
                type="radio"
                name="prompt-scope-pushback"
                className="mt-0.5"
                checked={pushPick === option}
                onChange={() => setPushPick(option)}
              />
              <span>{option}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        blockers.map((item) => (
          <fieldset key={item.id} className="space-y-1.5">
            <legend className="text-xs text-foreground">{item.question}</legend>
            <p className="text-xs leading-5 text-muted-foreground">{item.detail}</p>
            {item.options.map((option) => (
              <label key={option} className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
                <input
                  type="radio"
                  name={`prompt-scope-${item.id}`}
                  className="mt-0.5"
                  checked={picks[item.id] === option}
                  onChange={() => setPicks((prev) => ({ ...prev, [item.id]: option }))}
                />
                <span>{option}</span>
              </label>
            ))}
          </fieldset>
        ))
      )}
      <input
        className={cn(field, 'h-9')}
        aria-label="澄清决定"
        placeholder={pushback ? '或改口写明，含糊的话会记成未决' : '自由填写，可改掉上面的选项'}
        value={custom}
        onChange={(event) => setCustom(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnPrimary} disabled={!canSubmit} onClick={submit}>
          按这个继续
        </button>
        <button type="button" className={btnGhost} onClick={onDismiss}>
          直接继续
        </button>
      </div>
    </div>
  )
}
