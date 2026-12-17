import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

import { FloatingGlass } from '@/components/react-bits/GlassSurface/FloatingGlass'
import { btnGhost } from '@/modules/prompt-tools/ui'

export type ConfirmRequest = {
  title: string
  body?: string
  confirmLabel: string
  cancelLabel: string
  destructive?: boolean
}

export function ConfirmDialog({
  request,
  onConfirm,
  onCancel,
}: {
  request: ConfirmRequest | null
  onConfirm: () => void
  onCancel: () => void
}) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const onCancelRef = useRef(onCancel)
  onCancelRef.current = onCancel

  const open = request != null
  const destructive = request?.destructive === true

  useEffect(() => {
    if (!open) return
    const node = destructive ? cancelRef.current : confirmRef.current
    node?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onCancelRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, destructive])

  if (!request) return null

  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/30 p-4" onMouseDown={onCancel}>
      <div className="w-full max-w-sm" onMouseDown={(event) => event.stopPropagation()}>
      <FloatingGlass radius={16}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="workbench-confirm-title"
        aria-describedby={request.body ? 'workbench-confirm-body' : undefined}
        className="p-5 text-left text-popover-foreground"
      >
        <h2 id="workbench-confirm-title" className="text-[15px] font-medium">
          {request.title}
        </h2>
        {request.body ? (
          <p id="workbench-confirm-body" className="mt-2 text-[13px] leading-6 text-muted-foreground">
            {request.body}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button ref={cancelRef} type="button" className={btnGhost} onClick={onCancel}>
            {request.cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={
              request.destructive
                ? 'apple-press inline-flex h-11 min-[1024px]:h-9 items-center justify-center rounded-full bg-destructive px-4 text-[13px] font-medium text-destructive-foreground'
                : 'apple-press inline-flex h-11 min-[1024px]:h-9 items-center justify-center rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground'
            }
            onClick={onConfirm}
          >
            {request.confirmLabel}
          </button>
        </div>
      </div>
      </FloatingGlass>
      </div>
    </div>,
    document.body,
  )
}
