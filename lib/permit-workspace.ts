/**
 * Permit workspace (permit detail v4) — data shape passed from the server page
 * to the client, plus the pure role × stage logic for the readiness rail.
 *
 * Spec: docs/design-handoff/01_permit_detail/README.md ("Rail state table",
 * "v2 decisions"). Blockers always come from lib/readiness-engine.ts so the
 * rail and the server's 422 blocker lists agree.
 */

import type { ReadinessBlocker } from '@/lib/readiness-engine'

export type ViewerRole = 'admin' | 'coordinator' | 'reviewer'

export type WorkspaceStage =
  | 'assembling'
  | 'in_review'
  | 'sent_back'
  | 'ready'
  | 'submitted'
  | 'issued'
  | 'closed'

export type WorkspaceTab =
  | 'overview'
  | 'inspections'
  | 'checklist'
  | 'review'
  | 'documents'
  | 'tasks'
  | 'property'
  | 'ai'
  | 'activity'

export const WORKSPACE_TABS: WorkspaceTab[] = [
  'overview',
  'inspections',
  'checklist',
  'review',
  'documents',
  'tasks',
  'property',
  'ai',
  'activity',
]

export interface WorkspaceChecklistItem {
  id: string
  status: string
  notes: string | null
  requirement: {
    documentName: string
    documentCategory: string
    helpText: string | null
    isRequired: boolean
    isMandatoryForSubmission: boolean
  }
  document: { id: string; fileName: string; status: string; isVerified: boolean } | null
  waiver: { reason: string; byName: string; at: string | null } | null
  override: { id: string; reason: string; byName: string; at: string } | null
}

export interface WorkspaceAssignment {
  id: string
  status: string
  assignedAt: string
  startedAt: string | null
  dueDate: string | null
  completedAt: string | null
  reviewer: { id: string; name: string }
}

export interface WorkspaceComment {
  id: string
  body: string
  isResolved: boolean
  createdAt: string
  resolvedAt: string | null
  authorName: string
  onItem: string | null
}

export interface WorkspaceInspection {
  id: string
  type: string
  sortOrder: number
  scheduledAt: string | null
  inspector: string | null
  result: 'NOT_SCHEDULED' | 'SCHEDULED' | 'PASS' | 'PARTIAL' | 'FAIL'
  notes: string | null
  photoCount: number
  loggedAt: string | null
}

export interface WorkspaceDocument {
  id: string
  fileName: string
  category: string
  versionTag: string | null
  uploadedAt: string
  fileSize: number
  status: string
  isVerified: boolean
  notes: string | null
  uploadedByName: string
  linkedItem: string | null
}

export interface WorkspaceTask {
  id: string
  name: string
  description: string | null
  status: string
  assignedTo: string | null
  dueDate: string | null
  priority: string | null
}

export interface WorkspaceActivity {
  id: string
  description: string
  createdAt: string
  actorName: string
}

export interface WorkspaceReadiness {
  isReady: boolean
  canSendToReview: boolean
  checklistPct: number
  mandatoryDone: number
  mandatoryTotal: number
  blockers: ReadinessBlocker[]
  overridden: Array<{
    key: string
    message: string
    checklistItemId?: string
    overrideId: string
    reason: string
    createdAt: string
    createdBy: { id: string; name: string }
  }>
  warnings: Array<{ type: string; message: string }>
  /** Blockers left for the reviewer's Approve (uploads it verifies excluded) */
  approveBlockerCount: number
}

export interface WorkspaceData {
  viewer: { id: string; name: string; role: ViewerRole }
  permit: {
    id: string
    projectName: string
    projectAddress: string
    permitType: string
    permitNumber: string | null
    status: string
    internalStage: string | null
    billingStatus: string
    openedDate: string
    targetIssueDate: string | null
    submittedAt: string | null
    issuedAt: string | null
    lapsesAt: string | null
    county: string | null
    jurisdictionId: string | null
    jurisdictionNotes: string | null
    billingNotes: string | null
    customer: { id: string; name: string }
    contractor: { id: string; companyName: string }
    jurisdiction: {
      id: string
      name: string
      countyCode: string
      mhTargetDays: number
      permitLifeDays: number
    } | null
  }
  checklist: WorkspaceChecklistItem[]
  readiness: WorkspaceReadiness
  assignments: WorkspaceAssignment[]
  comments: WorkspaceComment[]
  routedReviewer: { id: string; name: string; source: 'default' | 'backup' } | null
  reviewerOptions: Array<{ id: string; name: string; queueCount: number }>
  inspections: WorkspaceInspection[]
  documents: WorkspaceDocument[]
  tasks: WorkspaceTask[]
  activity: WorkspaceActivity[]
  activityTotal: number
  exportProfileName: string | null
  /** "Today" on the server, so day counts render the same on server and client */
  now: string
}

// ── Stage ───────────────────────────────────────────────────────────────────

const SUBMITTED_STATUSES = new Set(['Submitted', 'InReview', 'RevisionsNeeded', 'Approved'])

export function deriveStage(input: {
  status: string
  internalStage: string | null
  assignments: Array<{ status: string; assignedAt: string }>
}): WorkspaceStage {
  if (input.status === 'FinaledClosed' || input.status === 'Canceled') return 'closed'
  if (input.status === 'Issued' || input.status === 'Inspections') return 'issued'
  if (SUBMITTED_STATUSES.has(input.status) || input.internalStage === 'WaitingOnCounty') {
    return 'submitted'
  }
  if (input.internalStage === 'ReadyToSubmit') return 'ready'
  if (input.assignments.some((a) => a.status === 'ASSIGNED' || a.status === 'IN_REVIEW')) {
    return 'in_review'
  }
  const latest = [...input.assignments].sort((a, b) => b.assignedAt.localeCompare(a.assignedAt))[0]
  if (latest?.status === 'SENT_BACK') return 'sent_back'
  return 'assembling'
}

export function defaultTab(stage: WorkspaceStage, role: ViewerRole): WorkspaceTab {
  switch (stage) {
    case 'assembling':
    case 'ready':
      return 'checklist'
    case 'in_review':
      return role === 'reviewer' ? 'review' : 'checklist'
    case 'sent_back':
      return 'review'
    case 'issued':
      return 'inspections'
    default:
      return 'overview'
  }
}

export function parseTab(value: string | null | undefined): WorkspaceTab | null {
  return value && (WORKSPACE_TABS as string[]).includes(value) ? (value as WorkspaceTab) : null
}

// ── Dates ───────────────────────────────────────────────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000

/** Whole days from `from` to `to`, floored (negative when `to` is earlier). */
export function daysBetween(from: string | Date, to: string | Date): number {
  const a = new Date(from).getTime()
  const b = new Date(to).getTime()
  return Math.floor((b - a) / DAY_MS)
}

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

export function longDate(iso: string | null | undefined): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

// ── Stage chip ──────────────────────────────────────────────────────────────

export type TagTone = 'neutral' | 'accent' | 'outline' | 'solid'

export function stageChip(
  stage: WorkspaceStage,
  data: Pick<WorkspaceData, 'permit' | 'assignments' | 'now'>
): { label: string; tone: TagTone } {
  const active = data.assignments.find((a) => a.status === 'ASSIGNED' || a.status === 'IN_REVIEW')
  switch (stage) {
    case 'assembling':
      return { label: 'Assembling', tone: 'neutral' }
    case 'in_review':
      return {
        label: active ? `In review · day ${daysBetween(active.assignedAt, data.now) + 1}` : 'In review',
        tone: 'outline',
      }
    case 'sent_back':
      return { label: 'Sent back', tone: 'solid' }
    case 'ready':
      return { label: 'Ready to submit', tone: 'accent' }
    case 'submitted':
      return {
        label: data.permit.status === 'Approved' ? 'Approved by county' : 'Submitted',
        tone: 'neutral',
      }
    case 'issued':
      return {
        label: data.permit.issuedAt
          ? `Inspections · day ${daysBetween(data.permit.issuedAt, data.now) + 1}`
          : 'Issued',
        tone: 'accent',
      }
    default:
      return { label: data.permit.status === 'Canceled' ? 'Canceled' : 'Closed', tone: 'neutral' }
  }
}

/** "Overdue · day 12 of 10" while the jurisdiction is past its review target. */
export function overdueLabel(data: Pick<WorkspaceData, 'permit' | 'now'>, stage: WorkspaceStage): string | null {
  if (stage !== 'submitted' || !data.permit.submittedAt || !data.permit.jurisdiction) return null
  const day = daysBetween(data.permit.submittedAt, data.now) + 1
  const target = data.permit.jurisdiction.mhTargetDays
  return day > target ? `Overdue · day ${day} of ${target}` : null
}

export function billingLabel(status: string): string {
  switch (status) {
    case 'SentToBilling':
      return 'Sent to billing'
    case 'Billed':
      return 'Billed'
    case 'Paid':
      return 'Paid'
    default:
      return 'Not sent to billing'
  }
}

// ── Checklist rows ──────────────────────────────────────────────────────────

export function isItemDone(item: WorkspaceChecklistItem): boolean {
  return (
    !!item.override ||
    item.status === 'VERIFIED' ||
    item.status === 'WAIVED' ||
    item.status === 'NOT_APPLICABLE'
  )
}

export function itemStatus(item: WorkspaceChecklistItem): { label: string; tone: TagTone } {
  if (item.override) return { label: 'Overridden', tone: 'outline' }
  switch (item.status) {
    case 'UPLOADED':
      return { label: 'Uploaded', tone: 'outline' }
    case 'VERIFIED':
      return { label: 'Verified', tone: 'accent' }
    case 'WAIVED':
      return { label: 'Waived', tone: 'neutral' }
    case 'NOT_APPLICABLE':
      return { label: 'Not applicable', tone: 'neutral' }
    case 'REJECTED':
      return { label: 'Rejected', tone: 'solid' }
    default:
      return { label: 'Pending', tone: 'neutral' }
  }
}

// ── Rail check lines ────────────────────────────────────────────────────────

export type CheckTone = 'urgent' | 'warning' | 'muted' | 'ok'

export interface CheckLine {
  key: string
  tone: CheckTone
  icon: 'x' | 'warn' | 'ok'
  text: string
  /** Blocker key an admin may override from this line */
  overrideTarget?: string
  /** Checklist item to jump to (mobile strip) */
  checklistItemId?: string
  /** Jump to the Review tab (comments line) */
  goReview?: boolean
}

export function checkLines(
  data: Pick<WorkspaceData, 'readiness' | 'checklist' | 'permit'>,
  isAdmin: boolean
): CheckLine[] {
  const names = new Map(data.checklist.map((i) => [i.id, i.requirement.documentName]))
  const lines: CheckLine[] = []

  const ordered = [...data.readiness.blockers].sort(
    (a, b) => Number(b.gate) - Number(a.gate) || Number(a.type === 'OPEN_REVIEW_COMMENTS') - Number(b.type === 'OPEN_REVIEW_COMMENTS')
  )
  for (const b of ordered) {
    const name = b.checklistItemId ? names.get(b.checklistItemId) : undefined
    let text = b.message
    let tone: CheckTone = 'urgent'
    let icon: CheckLine['icon'] = 'x'
    if (b.type === 'OPEN_REVIEW_COMMENTS') {
      const n = Number(b.message.match(/^(\d+)/)?.[1] ?? 0)
      text = n ? `${n} open review comment${n === 1 ? '' : 's'}` : 'Open review comments'
      tone = 'warning'
      icon = 'warn'
    } else if (name && b.type === 'MISSING_REQUIRED_DOCUMENT') {
      text = `${name} — blocks gate`
    } else if (name && b.type === 'UNVERIFIED_REQUIRED_DOCUMENT') {
      text = `${name} not verified`
      if (b.autoVerifiable) {
        // Uploaded and waiting on the reviewer: Approve verifies it.
        tone = 'warning'
        icon = 'warn'
      }
    } else if (name && b.type === 'WRONG_DOCUMENT_CATEGORY') {
      text = `${name} — wrong document type linked`
    }
    lines.push({
      key: b.key,
      tone,
      icon,
      text,
      overrideTarget: isAdmin && b.overridable ? b.key : undefined,
      checklistItemId: b.checklistItemId,
      goReview: b.type === 'OPEN_REVIEW_COMMENTS',
    })
  }

  for (const o of data.readiness.overridden) {
    const name = o.checklistItemId ? names.get(o.checklistItemId) : undefined
    const label = o.key === 'open_comments' ? 'Open comments' : name ?? o.message.replace(/\.$/, '')
    lines.push({
      key: `ov:${o.key}`,
      tone: 'muted',
      icon: 'ok',
      text: `${label} · overridden`,
      checklistItemId: o.checklistItemId,
      goReview: o.key === 'open_comments',
    })
  }

  for (const w of data.readiness.warnings) {
    if (w.type === 'UNVERIFIED_OPTIONAL_DOCUMENT') continue
    lines.push({ key: `w:${w.type}`, tone: 'muted', icon: 'warn', text: w.message })
  }

  if (data.permit.jurisdiction) {
    lines.push({
      key: 'ok:jurisdiction',
      tone: 'ok',
      icon: 'ok',
      text: `Jurisdiction linked · ${data.permit.jurisdiction.name}`,
    })
  }
  if (
    !data.readiness.blockers.some((b) => b.type.startsWith('CONTRACTOR_')) &&
    !data.readiness.overridden.some((o) => o.key.startsWith('contractor:'))
  ) {
    lines.push({ key: 'ok:contractor', tone: 'ok', icon: 'ok', text: 'Contractor credentials current' })
  }
  return lines
}

// ── Rail (role × stage) ─────────────────────────────────────────────────────

export type RailAction =
  | 'send'
  | 'assign_reviewer'
  | 'approve'
  | 'send_back'
  | 'resubmit'
  | 'submit'
  | 'preview_export'
  | 'log_inspection'
  | 'seed_inspections'
  | 'send_to_billing'

export interface RailModel {
  title: string
  sub: string
  hint: string
  primary: { label: string; action: RailAction; enabled: boolean } | null
  secondary: { label: string; action: RailAction } | null
  showReadiness: boolean
  showInspections: boolean
}

export function railModel(data: WorkspaceData, stage: WorkspaceStage): RailModel {
  const { viewer, readiness, permit } = data
  const isAdmin = viewer.role === 'admin'
  const active = data.assignments.find((a) => a.status === 'ASSIGNED' || a.status === 'IN_REVIEW')
  const latest = data.assignments[0]
  const jurisdictionName = permit.jurisdiction?.name ?? permit.county ?? 'the county'
  const gateCount = readiness.blockers.filter((b) => b.gate).length
  const approveCount = readiness.approveBlockerCount
  const reviewerActs = viewer.role === 'reviewer' || (isAdmin && stage === 'in_review')
  // The server only lets a reviewer act on their own assignment (admins: any).
  const ownsReview = isAdmin || active?.reviewer.id === viewer.id

  const rail: RailModel = {
    title: 'Next action',
    sub: '',
    hint: '',
    primary: null,
    secondary: null,
    showReadiness: stage !== 'issued' && stage !== 'closed',
    showInspections: stage === 'issued',
  }

  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

  if (reviewerActs) {
    rail.title = 'Your review'
    if (stage === 'assembling') {
      rail.sub = 'Not sent to review yet.'
      rail.hint = 'It lands in your Review Queue when the coordinator sends it.'
    } else if (stage === 'in_review' && active && !ownsReview) {
      rail.sub = `With reviewer ${active.reviewer.name}.`
      rail.hint = 'Assigned to another reviewer. Nothing for you on this package.'
    } else if (stage === 'in_review' && active) {
      if (active.dueDate) {
        const left = daysBetween(data.now, active.dueDate)
        rail.sub = `Due ${shortDate(active.dueDate)} · ${
          left >= 0 ? `${left} ${plural(left, 'day', 'days')} left` : `${-left} ${plural(-left, 'day', 'days')} late`
        }`
      } else {
        rail.sub = `Assigned ${shortDate(active.assignedAt)}${
          active.reviewer.id !== viewer.id ? ` to ${active.reviewer.name}` : ''
        }`
      }
      rail.primary = { label: 'Approve', action: 'approve', enabled: approveCount === 0 }
      rail.secondary = { label: 'Send back', action: 'send_back' }
      rail.hint =
        approveCount === 0
          ? 'All items clear. Approving verifies the uploaded documents and moves this to the coordinator’s Ready to submit lane.'
          : `Approve unlocks when ${
              approveCount === 1 ? 'the last blocker is' : `all ${approveCount} blockers are`
            } cleared${isAdmin ? ' or overridden.' : '.'}`
    } else if (stage === 'sent_back') {
      rail.sub = 'You sent this back. Waiting on the coordinator.'
      rail.hint = 'Nothing for you until it’s resubmitted.'
    } else if (stage === 'ready') {
      rail.sub = 'You approved this package.'
      rail.hint = 'Nothing left for you on this package.'
    } else if (stage === 'submitted') {
      rail.sub = `Submitted to ${jurisdictionName}.`
      rail.hint = 'Nothing left for you on this package.'
    } else {
      rail.sub = stage === 'issued' ? 'Permit issued.' : 'Closed.'
      rail.hint = 'Nothing left for you on this package.'
    }
    return rail
  }

  switch (stage) {
    case 'assembling': {
      if (data.routedReviewer) {
        rail.sub = `Reviewer: ${data.routedReviewer.name} (${permit.jurisdiction?.name ?? 'jurisdiction'} ${data.routedReviewer.source})`
        rail.primary = { label: 'Send to review', action: 'send', enabled: readiness.canSendToReview }
        rail.hint = readiness.canSendToReview
          ? `${data.routedReviewer.name} gets it in their Review Queue.`
          : `Send to review unlocks when ${
              gateCount === 1 ? 'the gate item is' : `all ${gateCount} gate items are`
            } cleared${isAdmin ? ' or overridden.' : '.'}`
      } else if (!permit.jurisdiction) {
        rail.sub = 'No jurisdiction linked.'
        rail.hint = 'Pick a county on the Overview tab to generate the checklist and route the review.'
      } else {
        rail.sub = 'Admin picks a reviewer.'
        if (isAdmin) {
          rail.primary = {
            label: 'Assign reviewer…',
            action: 'assign_reviewer',
            enabled: readiness.canSendToReview,
          }
          rail.hint = readiness.canSendToReview
            ? `${permit.jurisdiction.name} has no available default reviewer. Set one in Settings → Jurisdictions.`
            : 'Clear or override the gate items first.'
        } else {
          rail.hint = `${permit.jurisdiction.name} has no available default reviewer. An admin assigns one on this permit.`
        }
      }
      return rail
    }
    case 'in_review':
      rail.sub = active
        ? `With reviewer ${active.reviewer.name}${active.dueDate ? ` · due ${shortDate(active.dueDate)}` : ''}`
        : 'In review.'
      rail.primary = { label: 'Submit to county', action: 'submit', enabled: false }
      rail.hint = 'Submit unlocks after review is approved.'
      return rail
    case 'sent_back':
      rail.sub = `Returned by ${latest?.reviewer.name ?? 'the reviewer'}. Resolve comments and resubmit.`
      rail.primary = { label: 'Resubmit for review', action: 'resubmit', enabled: readiness.canSendToReview }
      rail.hint = readiness.canSendToReview
        ? `Goes back to ${latest?.reviewer.name ?? 'the reviewer'}.`
        : 'Resubmit unlocks when the gate items are cleared.'
      return rail
    case 'ready':
      rail.sub = data.exportProfileName
        ? `Review approved. Export profile: ${data.exportProfileName}.`
        : 'Review approved.'
      rail.secondary = { label: 'Preview export', action: 'preview_export' }
      rail.primary = { label: 'Submit to county', action: 'submit', enabled: readiness.isReady }
      rail.hint = readiness.isReady
        ? data.exportProfileName
          ? `Sends the package through the ${data.exportProfileName} export profile.`
          : `Marks the package submitted to ${jurisdictionName}.`
        : 'Something changed after approval. Clear the blockers above to submit.'
      return rail
    case 'submitted': {
      const submitted = permit.submittedAt
      const overdue = overdueLabel(data, stage)
      rail.sub = submitted
        ? `Submitted ${shortDate(submitted)} · day ${daysBetween(submitted, data.now) + 1}${
            permit.jurisdiction ? ` of ${jurisdictionName}’s ${permit.jurisdiction.mhTargetDays}-day target` : ''
          }.`
        : `Submitted to ${jurisdictionName}. The jurisdiction has the ball.`
      rail.hint = overdue
        ? 'Past target, so this shows as Overdue on the board.'
        : 'Watch for a comment cycle on the Board.'
      return rail
    }
    case 'issued': {
      rail.title = 'Inspections'
      rail.sub = `Permit issued${permit.issuedAt ? ` ${shortDate(permit.issuedAt)}` : ''}${
        permit.permitNumber ? ` · ${permit.permitNumber}` : ''
      }`
      const canLog = viewer.role !== 'reviewer'
      if (data.inspections.length === 0) {
        rail.primary = canLog ? { label: 'Add required inspections', action: 'seed_inspections', enabled: true } : null
        rail.hint = 'Copies the jurisdiction’s required inspection list onto this permit.'
      } else {
        const next = nextOpenInspection(data.inspections)
        rail.primary = canLog ? { label: 'Log inspection', action: 'log_inspection', enabled: !!next } : null
        rail.hint = next
          ? next.result === 'FAIL' || next.result === 'PARTIAL'
            ? `Logs the reinspection for ${next.type}.`
            : `Logs the result for ${next.type}.`
          : 'All inspections passed.'
      }
      if (canLog && permit.billingStatus === 'NotSent') {
        rail.secondary = { label: 'Send to billing', action: 'send_to_billing' }
      }
      return rail
    }
    default:
      rail.sub = permit.status === 'Canceled' ? 'Canceled.' : 'Finaled and closed.'
      rail.hint = 'No further actions.'
      return rail
  }
}

/**
 * The inspection "Log inspection" targets: next scheduled, else first
 * unscheduled, else the first failed/partial one awaiting reinspection.
 */
export function nextOpenInspection(inspections: WorkspaceInspection[]): WorkspaceInspection | null {
  const sorted = [...inspections].sort((a, b) => a.sortOrder - b.sortOrder)
  return (
    sorted.find((i) => i.result === 'SCHEDULED') ??
    sorted.find((i) => i.result === 'NOT_SCHEDULED') ??
    sorted.find((i) => i.result === 'FAIL' || i.result === 'PARTIAL') ??
    null
  )
}

export function inspectionWhen(i: WorkspaceInspection): string {
  if (!i.scheduledAt) return 'Not scheduled'
  return `${shortDate(i.scheduledAt)}${i.inspector ? ` · ${i.inspector}` : ''}`
}

export function inspectionResult(i: WorkspaceInspection): { label: string; tone: TagTone } {
  switch (i.result) {
    case 'PASS':
      return { label: 'Pass', tone: 'accent' }
    case 'PARTIAL':
      return { label: 'Partial', tone: 'outline' }
    case 'FAIL':
      return { label: 'Fail', tone: 'outline' }
    case 'SCHEDULED':
      return { label: 'Scheduled', tone: 'neutral' }
    default:
      return { label: 'Not scheduled', tone: 'neutral' }
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
