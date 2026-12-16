'use client'

/**
 * Workspace dialog — centered blueprint dialog on desktop, square bottom
 * sheet below 900px (design handoff v2 decision 4). Escape and the backdrop
 * close it; focus moves to the first field and returns on close.
 */

import React, { useEffect, useId, useRef, useState } from 'react'
import { Corners } from '@/components/ui/blueprint'
import { Button } from '@/components/ui/button'

export function WorkspaceDialog({
  title,
  body,
  onClose,
  children,
  footer,
}: {
  title: string
  body?: React.ReactNode
  onClose: () => void
  children?: React.ReactNode
  footer: React.ReactNode
}) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  // Callers often pass an inline onClose; keep it in a ref so the focus
  // effect runs once per open, not on every keystroke in the dialog.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const first = panelRef.current?.querySelector<HTMLElement>(
      'textarea, input, select, button:not([data-dialog-close])'
    )
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus?.()
    }
  }, [])

  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-[color-mix(in_srgb,var(--ind-neutral-900)_50%,transparent)] min-[900px]:items-center min-[900px]:justify-center min-[900px]:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="pp-blueprint relative flex w-full flex-col gap-3 border-x-0 border-b-0 bg-canvas px-5 pb-8 pt-5 min-[900px]:w-[min(460px,100%)] min-[900px]:border min-[900px]:p-5"
      >
        <span className="hidden min-[900px]:contents">
          <Corners />
        </span>
        <h2 id={titleId} className="font-heading text-[20px] font-semibold text-ink">
          {title}
        </h2>
        {body && <div className="text-[14px] text-ink">{body}</div>}
        {children}
        <div className="mt-2 flex gap-2 max-[899px]:[&>*]:min-h-12 max-[899px]:[&>*]:flex-1 min-[900px]:justify-end">
          {footer}
        </div>
      </div>
    </div>
  )
}

/** Reason dialog used by Override, Waive and Send back. */
export function ReasonDialog({
  title,
  body,
  label,
  placeholder,
  minLength,
  confirmLabel,
  validHint,
  onConfirm,
  onClose,
}: {
  title: string
  body: React.ReactNode
  label: string
  placeholder: string
  minLength: number
  confirmLabel: string
  validHint?: string
  onConfirm: (text: string) => Promise<string | null>
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fieldId = useId()
  const len = text.trim().length
  const ok = len >= minLength

  const submit = async () => {
    if (!ok || busy) return
    setBusy(true)
    setError(null)
    const failure = await onConfirm(text.trim())
    setBusy(false)
    if (failure) setError(failure)
    else onClose()
  }

  return (
    <WorkspaceDialog
      title={title}
      body={body}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} data-dialog-close>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!ok || busy} aria-disabled={!ok || busy}>
            {busy ? 'Saving…' : confirmLabel}
          </Button>
        </>
      }
    >
      <div>
        <label htmlFor={fieldId} className="mb-1 block text-[12px] text-muted">
          {label}
        </label>
        <textarea
          id={fieldId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          rows={4}
          className="pp-input min-h-[90px] resize-y"
        />
      </div>
      <span className="text-[12px] text-muted" aria-live="polite">
        {ok ? validHint ?? '' : `At least ${minLength} characters (${len}/${minLength})`}
      </span>
      {error && (
        <p role="alert" className="text-[13px] font-semibold text-destructive">
          {error}
        </p>
      )}
    </WorkspaceDialog>
  )
}
