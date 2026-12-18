'use client'

/**
 * Permit workspace — permit detail v4 (docs/design-handoff/01_permit_detail).
 *
 * Tabbed main column + sticky readiness rail on desktop; summary strip,
 * scrolling tabs and a pinned action bar below 900px. All data comes from the
 * server page; every mutation hits the existing API and then router.refresh()
 * re-renders with fresh server data (readiness included).
 */

import React, { useCallback, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Tag } from '@/components/ui/blueprint'
import { cn } from '@/lib/utils'
import { PropertyPanel } from '@/components/permits/property-panel'
import { checkAttachments } from '@/lib/attachment-check'
import { PermitValidator } from '@/components/ai/permit-validator'
import {
  billingLabel,
  checkLines,
  defaultTab,
  deriveStage,
  nextOpenInspection,
  overdueLabel,
  railModel,
  stageChip,
  type CheckLine,
  type RailAction,
  type WorkspaceChecklistItem,
  type WorkspaceComment,
  type WorkspaceData,
  type WorkspaceDocument,
  type WorkspaceTab,
  type WorkspaceTask,
} from '@/lib/permit-workspace'
import { MobileActionBar, ReadinessRail, SummaryStrip } from '@/components/permits/workspace/readiness-rail'
import { ChecklistTab } from '@/components/permits/workspace/checklist-tab'
import { ActivityTab, InspectionsTab, ReviewTab } from '@/components/permits/workspace/review-inspections-activity'
import { OverviewTab, type OverviewField } from '@/components/permits/workspace/overview-tab'
import { DocumentsTab, TasksTab, type ChecklistUpload } from '@/components/permits/workspace/documents-tasks'
import { ReasonDialog, WorkspaceDialog } from '@/components/permits/workspace/workspace-dialog'

type DialogState =
  | { kind: 'override'; target: string; label: string }
  | { kind: 'waive'; item: WorkspaceChecklistItem }
  | { kind: 'send_back' }
  | { kind: 'assign' }
  | { kind: 'inspection'; inspectionId?: string }
  | null

interface ApiFailure {
  error?: string
  blockers?: Array<{ message?: string } | string>
}

async function readFailure(res: Response, fallback: string): Promise<string> {
  const body: ApiFailure = await res.json().catch(() => ({}))
  const blockers = (body.blockers ?? [])
    .map((b) => (typeof b === 'string' ? b : b.message))
    .filter(Boolean)
  return blockers.length ? `${body.error ?? fallback}: ${blockers.join(' · ')}` : body.error ?? fallback
}

export function PermitWorkspace({
  data,
  initialTab,
}: {
  data: WorkspaceData
  initialTab: WorkspaceTab | null
}) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const { viewer, permit, readiness } = data
  const isAdmin = viewer.role === 'admin'
  const canEditPackage = viewer.role !== 'reviewer'

  const stage = deriveStage({ status: permit.status, internalStage: permit.internalStage, assignments: data.assignments })
  const [tab, setTabState] = useState<WorkspaceTab>(initialTab ?? defaultTab(stage, viewer.role))
  const [dialog, setDialog] = useState<DialogState>(null)
  const [error, setError] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<RailAction | null>(null)
  const [busyItem, setBusyItem] = useState<string | null>(null)
  const [rowError, setRowError] = useState<{ itemId: string; message: string } | null>(null)
  const [busyComment, setBusyComment] = useState<string | null>(null)
  const [regenerating, setRegenerating] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [stripOpen, setStripOpen] = useState(true)
  const [highlight, setHighlight] = useState<string | null>(null)
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const refresh = useCallback(() => startTransition(() => router.refresh()), [router])

  const setTab = useCallback((next: WorkspaceTab) => {
    setTabState(next)
    const url = new URL(window.location.href)
    url.searchParams.set('tab', next)
    window.history.replaceState(window.history.state, '', url.toString())
  }, [])

  /** fetch + refresh; resolves to an error message or null */
  const call = useCallback(
    async (url: string, init: RequestInit, fallback: string): Promise<string | null> => {
      try {
        const res = await fetch(url, { credentials: 'include', ...init })
        if (!res.ok) return await readFailure(res, fallback)
        refresh()
        return null
      } catch {
        return fallback
      }
    },
    [refresh]
  )
  const json = (method: string, body: unknown): RequestInit => ({
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  // ── Derived ───────────────────────────────────────────────────────────────
  const rail = useMemo(() => railModel(data, stage), [data, stage])
  const lines = useMemo(() => checkLines(data, isAdmin), [data, isAdmin])
  const chip = stageChip(stage, data)
  const overdue = overdueLabel(data, stage)
  const openComments = data.comments.filter((c) => !c.isResolved).length
  const passed = data.inspections.filter((i) => i.result === 'PASS').length
  const overrideKeys = useMemo(
    () =>
      new Map(
        readiness.blockers
          .filter((b) => b.checklistItemId && b.overridable)
          .map((b) => [b.checklistItemId!, b.key] as const)
      ),
    [readiness.blockers]
  )
  const commentsOverride = readiness.overridden.find((o) => o.key === 'open_comments')
  const latestAssignment = data.assignments[0] ?? null
  const showInspectionsTab = stage === 'issued' || data.inspections.length > 0

  const audit = checkAttachments(data.checklist, data.documents)
  const tabs: Array<{ key: WorkspaceTab; label: string; count?: string; mobile?: boolean }> = [
    { key: 'overview', label: 'Overview' },
    ...(showInspectionsTab
      ? [{ key: 'inspections' as const, label: 'Inspections', count: `${passed}/${data.inspections.length}` }]
      : []),
    { key: 'checklist', label: 'Checklist', count: `${readiness.checklistPct}%` },
    { key: 'review', label: 'Review', count: openComments ? String(openComments) : undefined },
    { key: 'documents', label: 'Documents', count: String(data.documents.length), mobile: false },
    {
      key: 'tasks',
      label: 'Tasks',
      count: String(data.tasks.filter((t) => t.status !== 'Completed').length || '') || undefined,
    },
    { key: 'property', label: 'Property' },
    { key: 'ai', label: 'AI check', count: audit.missing ? `${audit.missing} missing` : undefined },
    { key: 'activity', label: 'Activity' },
  ]
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const onTabKey = (e: React.KeyboardEvent, index: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const visible = tabs.filter((t) => tabRefs.current[t.key]?.offsetParent !== null)
    const pos = visible.findIndex((t) => t.key === tabs[index].key)
    const nextPos =
      e.key === 'Home' ? 0 : e.key === 'End' ? visible.length - 1 : (pos + (e.key === 'ArrowRight' ? 1 : -1) + visible.length) % visible.length
    const next = visible[nextPos]
    if (next) {
      setTab(next.key)
      tabRefs.current[next.key]?.focus()
    }
  }

  // ── Rail actions ──────────────────────────────────────────────────────────
  const runAction = async (action: RailAction) => {
    setError(null)
    if (action === 'send_back') return setDialog({ kind: 'send_back' })
    if (action === 'assign_reviewer') return setDialog({ kind: 'assign' })
    if (action === 'log_inspection') return setDialog({ kind: 'inspection' })
    if (action === 'preview_export') return downloadZip()
    setBusyAction(action)
    let failure: string | null = null
    switch (action) {
      case 'send':
      case 'resubmit':
      case 'approve':
        failure = await call(`/api/permits/${permit.id}/review`, json('POST', { action }), 'Review action failed')
        break
      case 'submit':
        failure = await call(`/api/permits/${permit.id}/submit`, { method: 'POST' }, 'Failed to submit to county')
        break
      case 'seed_inspections':
        failure = await seedInspections()
        break
      case 'send_to_billing':
        failure = await call(
          `/api/permits/${permit.id}`,
          json('PATCH', { billingStatus: 'SentToBilling' }),
          'Failed to send to billing'
        )
        break
    }
    setBusyAction(null)
    if (failure) setError(failure)
  }

  const seedInspections = async () => {
    setSeeding(true)
    const failure = await call(`/api/permits/${permit.id}/inspections`, { method: 'POST' }, 'Failed to add inspections')
    setSeeding(false)
    if (failure) setError(failure)
    return failure
  }

  const downloadZip = async () => {
    setDownloading(true)
    try {
      const res = await fetch(`/api/permits/${permit.id}/documents/download-all`, { credentials: 'include' })
      if (!res.ok) throw new Error()
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = res.headers.get('Content-Disposition')?.match(/filename="(.+)"/)?.[1] ?? `permit_${permit.id}_documents.zip`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      setError('Failed to download the document package')
    } finally {
      setDownloading(false)
    }
  }

  // ── Checklist actions ─────────────────────────────────────────────────────
  const itemCall = async (item: WorkspaceChecklistItem, work: () => Promise<string | null>) => {
    setBusyItem(item.id)
    setRowError(null)
    const failure = await work()
    setBusyItem(null)
    if (failure) setRowError({ itemId: item.id, message: failure })
  }
  const uploadDocument = async (form: {
    file: File
    category: string
    notes: string
    item?: WorkspaceChecklistItem
  }): Promise<{ id: string } | string> => {
    const fd = new FormData()
    fd.append('file', form.file)
    fd.append('category', form.category)
    if (form.notes) fd.append('notes', form.notes)
    if (form.item) {
      fd.append('checklistItemId', form.item.id)
      if (form.item.document) fd.append('replacesId', form.item.document.id)
    } else if (form.category === 'Inspection') {
      fd.append('purpose', 'inspection-photo')
    }
    try {
      const res = await fetch(`/api/permits/${permit.id}/documents`, { method: 'POST', credentials: 'include', body: fd })
      if (res.status === 401) return 'Your session has expired. Refresh the page and try again.'
      if (!res.ok) return await readFailure(res, 'Upload failed')
      const body = await res.json()
      return { id: body.data.id as string }
    } catch {
      return 'Upload failed'
    }
  }
  // Verify the linked document; the verify API also promotes the checklist row.
  const verifyChecklistDocument = async (item: WorkspaceChecklistItem): Promise<string | null> => {
    if (!item.document) return 'No document linked'
    return call(`/api/documents/${item.document.id}/verify`, json('POST', { isVerified: true }), 'Failed to verify')
  }
  const checklistHandlers = {
    upload: (item: WorkspaceChecklistItem, file: File) =>
      itemCall(item, async () => {
        const doc = await uploadDocument({
          file,
          category: item.requirement.documentCategory,
          notes: `Checklist: ${item.requirement.documentName}`,
          item,
        })
        if (typeof doc === 'string') return doc
        refresh()
        return null
      }),
    verify: (item: WorkspaceChecklistItem) => itemCall(item, () => verifyChecklistDocument(item)),
    restore: (item: WorkspaceChecklistItem) =>
      itemCall(item, () =>
        call(`/api/permits/${permit.id}/checklist/${item.id}`, json('PATCH', { status: 'PENDING' }), 'Failed to restore')
      ),
    link: (item: WorkspaceChecklistItem, documentId: string | null) =>
      itemCall(item, () =>
        call(
          `/api/permits/${permit.id}/checklist/${item.id}`,
          json('PATCH', { documentId, status: documentId ? 'UPLOADED' : 'PENDING' }),
          'Failed to link document'
        )
      ),
    waive: (item: WorkspaceChecklistItem) => setDialog({ kind: 'waive', item }),
    override: (item: WorkspaceChecklistItem) =>
      overrideKeys.has(item.id) &&
      setDialog({ kind: 'override', target: overrideKeys.get(item.id)!, label: item.requirement.documentName }),
    regenerate: async () => {
      setRegenerating(true)
      const failure = await call(`/api/permits/${permit.id}/checklist`, { method: 'POST' }, 'Failed to regenerate')
      setRegenerating(false)
      if (failure) setError(failure)
    },
  }

  const openOverride = (target: string) => {
    const line = lines.find((l) => l.overrideTarget === target)
    const label =
      target === 'open_comments'
        ? `${openComments} open review comment${openComments === 1 ? '' : 's'}`
        : line?.text.replace(/ — blocks gate$| not verified$/, '') ?? target
    setDialog({ kind: 'override', target, label })
  }

  const onStripLine = (line: CheckLine) => {
    if (line.goReview) return setTab('review')
    if (!line.checklistItemId) return
    setTab('checklist')
    setHighlight(line.checklistItemId)
    if (highlightTimer.current) clearTimeout(highlightTimer.current)
    highlightTimer.current = setTimeout(() => setHighlight(null), 1600)
    requestAnimationFrame(() =>
      document.getElementById(`checklist-item-${line.checklistItemId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    )
  }

  // ── Overview / documents / tasks / comments ───────────────────────────────
  const saveField = (field: OverviewField, value: string) => {
    if (field === 'status') {
      return call(`/api/permits/${permit.id}/status`, json('POST', { status: value }), 'Failed to update status')
    }
    const payload =
      field === 'targetIssueDate'
        ? { targetIssueDate: value ? new Date(`${value}T00:00:00Z`).toISOString() : null }
        : { [field]: value || null }
    return call(`/api/permits/${permit.id}`, json('PATCH', payload), 'Failed to update permit')
  }
  const resolveComment = async (c: WorkspaceComment) => {
    setBusyComment(c.id)
    const failure = await call(`/api/review-comments/${c.id}`, json('PATCH', { isResolved: true }), 'Failed to resolve comment')
    setBusyComment(null)
    if (failure) setError(failure)
  }
  const uploadFromDocuments = async (form: ChecklistUpload) => {
    const doc = await uploadDocument({ ...form, category: form.item.requirement.documentCategory })
    if (typeof doc === 'string') return doc
    refresh()
    return null
  }
  const saveDocNotes = (doc: WorkspaceDocument, notes: string) =>
    call(`/api/documents/${doc.id}`, json('PATCH', { notes }), 'Failed to save notes')
  const createTask = (task: { name: string; description: string; assignedTo: string; dueDate: string; priority: string }) =>
    call(
      `/api/permits/${permit.id}/tasks`,
      json('POST', {
        name: task.name,
        description: task.description || undefined,
        assignedTo: task.assignedTo || undefined,
        dueDate: task.dueDate ? new Date(`${task.dueDate}T00:00:00Z`).toISOString() : undefined,
        priority: task.priority,
      }),
      'Failed to create task'
    )
  const setTaskStatus = async (task: WorkspaceTask, status: string) => {
    const failure = await call(`/api/tasks/${task.id}`, json('PATCH', { status }), 'Failed to update task')
    if (failure) setError(failure)
  }

  // ── Mobile strip model ────────────────────────────────────────────────────
  const blockerCount = readiness.blockers.length
  const strip =
    stage === 'issued'
      ? {
          big: `${passed}/${data.inspections.length}`,
          sub: 'inspections passed',
          urgent: false,
          pct: data.inspections.length ? (passed / data.inspections.length) * 100 : 0,
        }
      : {
          big: `${readiness.checklistPct}%`,
          sub: blockerCount ? `${blockerCount} blocker${blockerCount === 1 ? '' : 's'}` : 'Ready · no blockers',
          urgent: blockerCount > 0,
          pct: readiness.checklistPct,
        }

  const panelId = `panel-${tab}`

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-[22px] pb-48 min-[900px]:pb-12">
      <nav aria-label="Breadcrumb" className="flex gap-1.5 text-[13px] text-muted">
        <Link href="/permits" className="text-muted no-underline hover:text-ink">
          Permits
        </Link>
        <span aria-hidden>/</span>
        <span>{permit.permitNumber ?? permit.projectName}</span>
      </nav>

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-[12px] text-muted min-[900px]:hidden">
            {[permit.permitNumber, permit.jurisdiction?.name ?? permit.county].filter(Boolean).join(' · ')}
          </span>
          <h1 className="text-[28px] text-ink min-[900px]:text-[40px] [text-wrap:pretty]">{permit.projectName}</h1>
          <div className="hidden text-[14px] text-muted min-[900px]:block">
            {[
              permit.projectAddress,
              permit.permitType === 'MobileHome' ? 'Mobile home' : permit.permitType,
              permit.jurisdiction ? `${permit.jurisdiction.name} (${permit.jurisdiction.countyCode})` : permit.county,
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
        <div className="flex flex-none flex-wrap gap-2">
          <Tag tone={chip.tone}>{chip.label}</Tag>
          {overdue && <Tag tone="solid">{overdue}</Tag>}
          <Tag tone="neutral">{billingLabel(permit.billingStatus)}</Tag>
        </div>
      </header>

      {error && (
        <div role="alert" className="flex items-start justify-between gap-3 border border-destructive px-4 py-3">
          <p className="text-[14px] font-semibold text-destructive">{error}</p>
          <button type="button" onClick={() => setError(null)} className="text-[13px] text-muted hover:text-ink">
            Dismiss
          </button>
        </div>
      )}

      <SummaryStrip
        {...strip}
        open={stripOpen}
        onToggle={() => setStripOpen((v) => !v)}
        lines={stage === 'issued' ? [] : lines}
        onLine={onStripLine}
        onOverride={openOverride}
      />

      <div className="grid items-start gap-8 min-[900px]:grid-cols-[minmax(0,1fr)_320px]">
        <section className="flex min-w-0 flex-col gap-5">
          <div
            role="tablist"
            aria-label="Permit sections"
            className="-mx-4 flex flex-none gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] min-[900px]:mx-0 min-[900px]:flex-wrap min-[900px]:overflow-visible min-[900px]:px-0"
          >
            {tabs.map((t, index) => {
              const on = t.key === tab
              return (
                <button
                  key={t.key}
                  ref={(el) => {
                    tabRefs.current[t.key] = el
                  }}
                  type="button"
                  role="tab"
                  id={`tab-${t.key}`}
                  aria-selected={on}
                  aria-controls={on ? panelId : undefined}
                  tabIndex={on ? 0 : -1}
                  onClick={() => setTab(t.key)}
                  onKeyDown={(e) => onTabKey(e, index)}
                  className={cn(
                    'inline-flex min-h-11 flex-none items-center gap-1.5 whitespace-nowrap border px-3 text-[14px] font-semibold transition-colors min-[900px]:min-h-[34px]',
                    on
                      ? 'border-accent bg-accent text-accent-foreground hover:bg-steel-600'
                      : 'border-border text-ink hover:bg-[var(--band-hover)]',
                    t.mobile === false && !on && 'max-[899px]:hidden'
                  )}
                >
                  {t.label}
                  {t.count && <span className="text-[12px] font-normal opacity-80">{t.count}</span>}
                </button>
              )
            })}
          </div>

          <div role="tabpanel" id={panelId} aria-labelledby={`tab-${tab}`} tabIndex={0} className="focus:outline-none">
            {tab === 'overview' && <OverviewTab data={data} canEdit={canEditPackage} onSave={saveField} />}
            {tab === 'inspections' && (
              <InspectionsTab
                inspections={data.inspections}
                canSeed={canEditPackage && stage === 'issued'}
                canLog={canEditPackage}
                seeding={seeding}
                onSeed={() => void seedInspections()}
                onLog={(n) => setDialog({ kind: 'inspection', inspectionId: n.id })}
              />
            )}
            {tab === 'checklist' && (
              <ChecklistTab
                items={data.checklist}
                documents={data.documents}
                role={viewer.role}
                hasJurisdiction={!!permit.jurisdictionId}
                overrideKeys={overrideKeys}
                busyItem={busyItem}
                rowError={rowError}
                highlight={highlight}
                regenerating={regenerating}
                handlers={checklistHandlers}
              />
            )}
            {tab === 'review' && (
              <ReviewTab
                comments={data.comments}
                latest={latestAssignment}
                canResolve={canEditPackage}
                busyComment={busyComment}
                commentsOverride={
                  commentsOverride ? { reason: commentsOverride.reason, byName: commentsOverride.createdBy.name } : null
                }
                onResolve={resolveComment}
              />
            )}
            {tab === 'documents' && (
              <DocumentsTab
                items={data.checklist}
                documents={data.documents}
                canUpload={canEditPackage}
                downloading={downloading}
                onDownloadAll={downloadZip}
                onUpload={uploadFromDocuments}
                onSaveNotes={saveDocNotes}
              />
            )}
            {tab === 'tasks' && (
              <TasksTab tasks={data.tasks} canEdit={canEditPackage} onCreate={createTask} onStatus={setTaskStatus} />
            )}
            {tab === 'property' && <PropertyPanel address={permit.projectAddress} />}
            {tab === 'ai' && <PermitValidator
              key={JSON.stringify([permit.permitType, data.checklist.map(i => [i.id, i.document?.id, i.status, i.requirement.documentName])])}
              data={data}
              openChecklist={() => setTab('checklist')}
            />}
            {tab === 'activity' && <ActivityTab activity={data.activity} total={data.activityTotal} />}
          </div>
        </section>

        <div className="hidden min-[900px]:block">
          <ReadinessRail
            rail={rail}
            pct={readiness.checklistPct}
            done={readiness.mandatoryDone}
            total={readiness.mandatoryTotal}
            lines={lines}
            inspections={{
              passed,
              total: data.inspections.length,
              inspections: data.inspections,
              lapsesAt: permit.lapsesAt,
              permitLifeDays: permit.jurisdiction?.permitLifeDays ?? 180,
            }}
            busy={busyAction}
            onAction={runAction}
            onOverride={openOverride}
          />
        </div>
      </div>

      <MobileActionBar rail={rail} busy={busyAction} onAction={runAction} />

      {dialog?.kind === 'override' && (
        <ReasonDialog
          title="Override blocker"
          body={`${dialog.label} will stop blocking this package. The override and your reason are logged to Activity.`}
          label="Reason"
          placeholder="e.g. County accepted the prior sealed plan by email"
          minLength={10}
          confirmLabel="Override"
          validHint={`Logged as ${viewer.name}`}
          onClose={() => setDialog(null)}
          onConfirm={(reason) =>
            call(`/api/permits/${permit.id}/overrides`, json('POST', { target: dialog.target, reason }), 'Failed to override')
          }
        />
      )}
      {dialog?.kind === 'waive' && (
        <ReasonDialog
          title="Waive requirement"
          body={`${dialog.item.requirement.documentName} is marked Waived and no longer counts toward the checklist. Restore it any time. Your reason is logged to Activity.`}
          label="Reason"
          placeholder="e.g. The county doesn’t require a survey for interior-only work"
          minLength={10}
          confirmLabel="Waive"
          validHint={`Logged as ${viewer.name}`}
          onClose={() => setDialog(null)}
          onConfirm={(reason) =>
            call(
              `/api/permits/${permit.id}/checklist/${dialog.item.id}`,
              json('PATCH', { status: 'WAIVED', waiverReason: reason }),
              'Failed to waive'
            )
          }
        />
      )}
      {dialog?.kind === 'send_back' && (
        <ReasonDialog
          title="Send back to coordinator"
          body="Your note becomes a review comment on the package."
          label="Note"
          placeholder="What needs to change?"
          minLength={5}
          confirmLabel="Send back"
          onClose={() => setDialog(null)}
          onConfirm={async (note) => {
            const failure = await call(
              `/api/permits/${permit.id}/review`,
              json('POST', { action: 'send_back', note }),
              'Failed to send back'
            )
            if (!failure) setTab('review')
            return failure
          }}
        />
      )}
      {dialog?.kind === 'assign' && (
        <AssignReviewerDialog
          options={data.reviewerOptions}
          onClose={() => setDialog(null)}
          onConfirm={(reviewerId, dueDate) =>
            call(
              `/api/permits/${permit.id}/review`,
              json('POST', { reviewerId, dueDate: dueDate ? new Date(`${dueDate}T00:00:00Z`).toISOString() : undefined }),
              'Failed to assign reviewer'
            )
          }
        />
      )}
      {dialog?.kind === 'inspection' && (
        <InspectionDialog
          data={data}
          inspectionId={dialog.inspectionId}
          onClose={() => setDialog(null)}
          uploadPhoto={(file, type) =>
            uploadDocument({ file, category: 'Inspection', notes: `Inspection photo: ${type}` })
          }
          onConfirm={(inspectionId, body) =>
            call(`/api/permits/${permit.id}/inspections/${inspectionId}`, json('PATCH', body), 'Failed to log inspection')
          }
        />
      )}
    </div>
  )
}

function AssignReviewerDialog({
  options,
  onClose,
  onConfirm,
}: {
  options: WorkspaceData['reviewerOptions']
  onClose: () => void
  onConfirm: (reviewerId: string, dueDate: string) => Promise<string | null>
}) {
  const [reviewerId, setReviewerId] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <WorkspaceDialog
      title="Assign reviewer"
      body="This jurisdiction has no available default reviewer. Pick one for this package."
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} data-dialog-close>
            Cancel
          </Button>
          <Button
            disabled={!reviewerId || busy}
            onClick={async () => {
              setBusy(true)
              setError(null)
              const failure = await onConfirm(reviewerId, dueDate)
              setBusy(false)
              if (failure) setError(failure)
              else onClose()
            }}
          >
            {busy ? 'Assigning…' : 'Send to review'}
          </Button>
        </>
      }
    >
      <label className="flex flex-col gap-1 text-[12px] text-muted">
        Reviewer
        <select value={reviewerId} onChange={(e) => setReviewerId(e.target.value)} className="pp-input">
          <option value="">Select…</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} · {o.queueCount} in queue
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-[12px] text-muted">
        Due date (optional)
        <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="pp-input" />
      </label>
      {error && (
        <p role="alert" className="text-[13px] font-semibold text-destructive">
          {error}
        </p>
      )}
    </WorkspaceDialog>
  )
}

function InspectionDialog({
  data,
  inspectionId,
  onClose,
  uploadPhoto,
  onConfirm,
}: {
  data: WorkspaceData
  /** Row action target; defaults to the next open inspection */
  inspectionId?: string
  onClose: () => void
  uploadPhoto: (file: File, type: string) => Promise<{ id: string } | string>
  onConfirm: (
    inspectionId: string,
    body: { result: string; notes: string | null; inspector: string | null; photoDocumentIds: string[] }
  ) => Promise<string | null>
}) {
  const target =
    (inspectionId && data.inspections.find((i) => i.id === inspectionId)) || nextOpenInspection(data.inspections)
  const [result, setResult] = useState<'PASS' | 'PARTIAL' | 'FAIL'>('PASS')
  const [notes, setNotes] = useState('')
  const [inspector, setInspector] = useState(target?.inspector ?? '')
  const [photos, setPhotos] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)

  if (!target) return null

  const save = async () => {
    setBusy(true)
    setError(null)
    const ids: string[] = []
    for (const file of photos) {
      const uploaded = await uploadPhoto(file, target.type)
      if (typeof uploaded === 'string') {
        setBusy(false)
        setError(`${file.name}: ${uploaded}`)
        return
      }
      ids.push(uploaded.id)
    }
    const failure = await onConfirm(target.id, {
      result,
      notes: notes.trim() || null,
      inspector: inspector.trim() || null,
      photoDocumentIds: ids,
    })
    setBusy(false)
    if (failure) setError(failure)
    else onClose()
  }

  return (
    <WorkspaceDialog
      title="Log inspection"
      body={`${target.type}${target.scheduledAt ? ` · ${new Date(target.scheduledAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}` : ' · Today'}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} data-dialog-close>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save result'}
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <div role="radiogroup" aria-label="Result" className="inline-flex border border-border">
          {(['PASS', 'PARTIAL', 'FAIL'] as const).map((r, i) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={result === r}
              onClick={() => setResult(r)}
              className={cn(
                'min-h-11 px-3 text-[13px] min-[900px]:min-h-[34px]',
                i > 0 && 'border-l border-border',
                result === r ? 'bg-accent text-accent-foreground' : 'text-ink hover:bg-[var(--band-hover)]'
              )}
            >
              {r === 'PASS' ? 'Pass' : r === 'PARTIAL' ? 'Partial' : 'Fail'}
            </button>
          ))}
        </div>
        <input
          ref={photoInput}
          type="file"
          accept="image/jpeg,image/png,image/gif"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            setPhotos((p) => [...p, ...files])
            e.target.value = ''
          }}
        />
        <Button variant="outline" onClick={() => photoInput.current?.click()} className="max-[899px]:min-h-11">
          {photos.length ? `${photos.length} photo${photos.length === 1 ? '' : 's'} · add more` : 'Attach photos'}
        </Button>
      </div>
      <label className="flex flex-col gap-1 text-[12px] text-muted">
        Inspector
        <input value={inspector} onChange={(e) => setInspector(e.target.value)} className="pp-input" placeholder="Jurisdiction inspector" />
      </label>
      <label className="flex flex-col gap-1 text-[12px] text-muted">
        Notes
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          className="pp-input"
          placeholder="Inspector remarks, corrections needed"
        />
      </label>
      <span className="text-[12px] text-muted">Notes are optional.</span>
      {error && (
        <p role="alert" className="text-[13px] font-semibold text-destructive">
          {error}
        </p>
      )}
    </WorkspaceDialog>
  )
}
