'use client'

/**
 * Checklist tab — county checklist with Upload / Verify / Replace / Restore,
 * Waive… (optional items, any role) and Override… (required/gate, admin).
 * Desktop: rows in one blueprint frame. Mobile: one card per item.
 */

import React, { useRef } from 'react'
import { Button } from '@/components/ui/button'
import { BlueprintFrame, Mark, ProgressBar, Tag } from '@/components/ui/blueprint'
import { cn } from '@/lib/utils'
import {
  isItemDone,
  itemStatus,
  type ViewerRole,
  type WorkspaceChecklistItem,
  type WorkspaceDocument,
} from '@/lib/permit-workspace'

export interface ChecklistHandlers {
  upload: (item: WorkspaceChecklistItem, file: File) => void
  verify: (item: WorkspaceChecklistItem) => void
  restore: (item: WorkspaceChecklistItem) => void
  link: (item: WorkspaceChecklistItem, documentId: string | null) => void
  waive: (item: WorkspaceChecklistItem) => void
  override: (item: WorkspaceChecklistItem) => void
  regenerate: () => void
}

function primaryAction(
  item: WorkspaceChecklistItem,
  role: ViewerRole
): { label: string; kind: 'upload' | 'verify' | 'restore' | 'none' } {
  const canUpload = role !== 'reviewer'
  if (item.status === 'WAIVED' || item.status === 'NOT_APPLICABLE') {
    const optional = !item.requirement.isRequired && !item.requirement.isMandatoryForSubmission
    const canRestore = role === 'admin' || (optional && role === 'coordinator')
    return canRestore ? { label: 'Restore', kind: 'restore' } : { label: '', kind: 'none' }
  }
  if (item.status === 'UPLOADED' && item.document) {
    return { label: 'Verify', kind: 'verify' }
  }
  if (!canUpload) return { label: '', kind: 'none' }
  if (item.status === 'VERIFIED') return { label: 'Replace', kind: 'upload' }
  return { label: 'Upload', kind: 'upload' }
}

function sideAction(item: WorkspaceChecklistItem, role: ViewerRole, overrideKeys: Map<string, string>) {
  if (isItemDone(item)) return null
  const optional = !item.requirement.isRequired && !item.requirement.isMandatoryForSubmission
  if (optional) return { label: 'Waive…', kind: 'waive' as const }
  if (role !== 'admin') return null
  // Gate items are overridden (they are readiness blockers); required non-gate
  // items aren't blockers, so an admin waives them instead.
  if (item.requirement.isMandatoryForSubmission && overrideKeys.has(item.id)) {
    return { label: 'Override…', kind: 'override' as const }
  }
  return { label: 'Waive…', kind: 'waive' as const }
}

function ReasonLine({ item }: { item: WorkspaceChecklistItem }) {
  if (item.override) {
    return (
      <span className="text-[13px] italic text-muted">
        Overridden by {item.override.byName}: “{item.override.reason}”
      </span>
    )
  }
  if (item.waiver) {
    return (
      <span className="text-[13px] italic text-muted">
        Waived by {item.waiver.byName}: “{item.waiver.reason}”
      </span>
    )
  }
  return null
}

function UploadButton({
  label,
  busy,
  onFile,
  className,
}: {
  label: string
  busy: boolean
  onFile: (f: File) => void
  className?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />
      <Button variant="outline" className={className} disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Uploading…' : label}
      </Button>
    </>
  )
}

export function ChecklistTab({
  items,
  documents,
  role,
  hasJurisdiction,
  overrideKeys,
  busyItem,
  rowError,
  highlight,
  regenerating,
  handlers,
}: {
  items: WorkspaceChecklistItem[]
  documents: WorkspaceDocument[]
  role: ViewerRole
  hasJurisdiction: boolean
  /** checklistItemId → key of its current overridable readiness blocker */
  overrideKeys: Map<string, string>
  busyItem: string | null
  rowError: { itemId: string; message: string } | null
  highlight: string | null
  regenerating: boolean
  handlers: ChecklistHandlers
}) {
  const done = items.filter(isItemDone).length
  const total = items.length
  const canEdit = role !== 'reviewer'

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-baseline gap-3">
        <h2 className="font-heading text-[25px] font-semibold text-ink">County checklist</h2>
        {total > 0 && (
          <span className="text-[14px] text-muted">
            {done} of {total} complete
          </span>
        )}
      </div>
      {canEdit && (
        <Button variant="outline" onClick={handlers.regenerate} disabled={regenerating || !hasJurisdiction}>
          {regenerating ? 'Regenerating…' : 'Regenerate'}
        </Button>
      )}
    </div>
  )

  if (!hasJurisdiction) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <p className="text-[15px] text-muted">
          No jurisdiction assigned. Pick a county on the Overview tab to generate the document checklist.
        </p>
      </div>
    )
  }
  if (total === 0) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <p className="text-[15px] text-muted">No requirements found for this county and permit type.</p>
      </div>
    )
  }

  const row = (item: WorkspaceChecklistItem, layout: 'desk' | 'mob') => {
    const status = itemStatus(item)
    const act = primaryAction(item, role)
    const side = sideAction(item, role, overrideKeys)
    const busy = busyItem === item.id
    const actionButton =
      act.kind === 'upload' ? (
        <UploadButton
          label={act.label}
          busy={busy}
          onFile={(f) => handlers.upload(item, f)}
          className={layout === 'desk' ? 'w-[110px]' : 'min-h-11 min-w-[110px]'}
        />
      ) : act.kind === 'none' ? (
        layout === 'desk' ? <span className="w-[110px]" /> : null
      ) : (
        <Button
          variant="outline"
          disabled={busy}
          className={layout === 'desk' ? 'w-[110px]' : 'min-h-11 min-w-[110px]'}
          onClick={() => (act.kind === 'verify' ? handlers.verify(item) : handlers.restore(item))}
        >
          {busy ? 'Saving…' : act.label}
        </Button>
      )
    const fileLink = item.document ? (
      <a
        href={`/api/documents/${item.document.id}/download`}
        className="truncate text-[13px] text-steel-700 hover:text-steel-800"
      >
        {item.document.fileName}
      </a>
    ) : null
    const linkSelect =
      canEdit && documents.length > 0 && !(item.status === 'WAIVED' || item.status === 'NOT_APPLICABLE') ? (
        <select
          aria-label={`Link an existing document to ${item.requirement.documentName}`}
          value={item.document?.id ?? ''}
          disabled={busy}
          onChange={(e) => handlers.link(item, e.target.value || null)}
          className="max-w-[10rem] truncate border border-border bg-transparent px-1.5 py-0.5 text-[12px] text-ink"
        >
          <option value="">Link doc…</option>
          {documents.filter(d => d.category === item.requirement.documentCategory && d.status !== 'Rejected').map((d) => (
            <option key={d.id} value={d.id}>
              {d.fileName}
            </option>
          ))}
        </select>
      ) : null
    const sideButton = side ? (
      <button
        type="button"
        onClick={() => (side.kind === 'waive' ? handlers.waive(item) : handlers.override(item))}
        className={cn(
          'px-1 font-heading text-[13px] font-semibold text-accent hover:bg-steel-100',
          layout === 'mob' && 'ml-auto min-h-11'
        )}
      >
        {side.label}
      </button>
    ) : null
    const error =
      rowError?.itemId === item.id ? (
        <p role="alert" className="text-[13px] font-semibold text-destructive">
          {rowError.message}
        </p>
      ) : null

    if (layout === 'desk') {
      return (
        <li
          key={item.id}
          className="grid grid-cols-[minmax(0,1fr)_auto_110px] items-center gap-4 border-b border-border px-[22px] py-3.5 last:border-b-0 hover:bg-surface-inset"
        >
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{item.requirement.documentName}</span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-muted">{item.requirement.documentCategory}</span>
              {item.requirement.isRequired && <Mark>Required</Mark>}
              {item.requirement.isMandatoryForSubmission && <Mark gate>Blocks gate</Mark>}
              {fileLink}
              {linkSelect}
              {sideButton}
            </div>
            <ReasonLine item={item} />
            {error}
          </div>
          <Tag tone={status.tone}>{status.label}</Tag>
          {actionButton}
        </li>
      )
    }
    return (
      <li key={item.id}>
        <BlueprintFrame
          className={cn(
            'flex flex-col gap-2 px-4 py-3.5 transition-colors duration-300',
            highlight === item.id && 'bg-steel-100'
          )}
          id={`checklist-item-${item.id}`}
        >
          <div className="flex items-start justify-between gap-2.5">
            <span className="text-[15px] font-semibold text-ink">{item.requirement.documentName}</span>
            <Tag tone={status.tone} className="flex-none">
              {status.label}
            </Tag>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[13px] text-muted">{item.requirement.documentCategory}</span>
            {item.requirement.isRequired && <Mark>Required</Mark>}
            {item.requirement.isMandatoryForSubmission && <Mark gate>Blocks gate</Mark>}
          </div>
          <ReasonLine item={item} />
          <div className="flex items-center gap-2">
            {actionButton}
            {fileLink && <span className="min-w-0 flex-1 truncate">{fileLink}</span>}
            {sideButton}
          </div>
          {linkSelect}
          {error}
        </BlueprintFrame>
      </li>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {header}
      <ProgressBar pct={total ? (done / total) * 100 : 0} label="Checklist complete" className="h-1.5" />
      <BlueprintFrame className="hidden min-[900px]:block">
        <ul>{items.map((i) => row(i, 'desk'))}</ul>
      </BlueprintFrame>
      <ul className="flex flex-col gap-2.5 min-[900px]:hidden">{items.map((i) => row(i, 'mob'))}</ul>
    </div>
  )
}
