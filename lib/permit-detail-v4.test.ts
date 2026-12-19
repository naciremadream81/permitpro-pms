/**
 * Permit detail v4: review routing, inspections lapse rule, approve blockers.
 * Run: npx tsx --test lib/permit-detail-v4.test.ts
 */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import path from 'path'
import { pickReviewer } from './review-routing'
import { computeLapsesAt, isInspectionListStale, nextInspection } from './inspections'
import { blockersForApprove, isOverridableBlockerType, type ReadinessResult } from './readiness-engine'
import { can } from './permissions'

const reviewer = (id: string, over: Partial<{ role: string; isOut: boolean }> = {}) => ({
  id,
  name: id,
  role: over.role ?? 'reviewer',
  isOut: over.isOut ?? false,
})

describe('review routing', () => {
  it('uses the default reviewer when available', () => {
    assert.deepEqual(pickReviewer(reviewer('a'), reviewer('b')), { id: 'a', name: 'a', source: 'default' })
  })
  it('falls back to the backup when the default is out', () => {
    assert.equal(pickReviewer(reviewer('a', { isOut: true }), reviewer('b'))?.source, 'backup')
  })
  it('returns null when neither is available (admin picks)', () => {
    assert.equal(pickReviewer(null, reviewer('b', { isOut: true })), null)
    assert.equal(pickReviewer(reviewer('a', { role: 'coordinator' }), null), null)
  })
})

describe('inspections', () => {
  const day = 24 * 60 * 60 * 1000
  it('lapses permitLifeDays after issue when nothing passed', () => {
    const issued = new Date('2026-03-20T00:00:00Z')
    assert.equal(computeLapsesAt(issued, [], 180)?.getTime(), issued.getTime() + 180 * day)
  })
  it('restarts the clock at the latest pass', () => {
    const issued = new Date('2026-03-20T00:00:00Z')
    const pass = new Date('2026-04-02T00:00:00Z')
    assert.equal(computeLapsesAt(issued, [null, pass], 180)?.getTime(), pass.getTime() + 180 * day)
  })
  it('targets the next scheduled inspection, else the first unscheduled', () => {
    const rows = [
      { id: 'f', result: 'PASS', sortOrder: 0 },
      { id: 'u', result: 'NOT_SCHEDULED', sortOrder: 1 },
      { id: 's', result: 'SCHEDULED', sortOrder: 2 },
    ]
    assert.equal(nextInspection(rows)?.id, 's')
    assert.equal(nextInspection(rows.filter((r) => r.id !== 's'))?.id, 'u')
    assert.equal(nextInspection([{ result: 'PASS', sortOrder: 0 }]), null)
  })
  it('flags lists older than 60 days, or never verified, as stale', () => {
    const now = new Date('2026-06-01T00:00:00Z')
    assert.equal(isInspectionListStale(null, now), true)
    assert.equal(isInspectionListStale(new Date(now.getTime() - 61 * day), now), true)
    assert.equal(isInspectionListStale(new Date(now.getTime() - 10 * day), now), false)
  })
})

describe('readiness overrides and approve', () => {
  it('approve ignores uploaded documents it will verify, nothing else', () => {
    const base = { gate: false, overridable: true, message: '' }
    const result: ReadinessResult = {
      isReady: false,
      canSendToReview: true,
      overridden: [],
      warnings: [],
      checklistPct: 50,
      mandatoryDone: 1,
      mandatoryTotal: 2,
      blockers: [
        { ...base, key: 'item:1', type: 'UNVERIFIED_REQUIRED_DOCUMENT', autoVerifiable: true },
        { ...base, key: 'item:2', type: 'UNVERIFIED_REQUIRED_DOCUMENT', autoVerifiable: false },
        { ...base, key: 'open_comments', type: 'OPEN_REVIEW_COMMENTS' },
      ],
    }
    assert.deepEqual(
      blockersForApprove(result).map((b) => b.key),
      ['item:2', 'open_comments']
    )
  })
  it('package-setup blockers cannot be overridden', () => {
    assert.equal(isOverridableBlockerType('MISSING_JURISDICTION'), false)
    assert.equal(isOverridableBlockerType('NO_CHECKLIST_ITEMS'), false)
    assert.equal(isOverridableBlockerType('CONTRACTOR_LICENSE_EXPIRED'), true)
    assert.equal(isOverridableBlockerType('OPEN_REVIEW_COMMENTS'), true)
  })
  it('engine skips blockers with an active override', () => {
    const source = fs.readFileSync(path.join(process.cwd(), 'lib/readiness-engine.ts'), 'utf8')
    assert.match(source, /readinessOverrides:\s*\{\s*where:\s*\{\s*revokedAt:\s*null\s*\}/)
    assert.match(source, /activeOverrides\.get\(blocker\.key\)/)
  })
  it('override endpoint is admin-only and requires a live, overridable blocker', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'app/api/permits/[id]/overrides/route.ts'),
      'utf8'
    )
    assert.match(source, /requirePermission\(session, 'override_readiness', 'checklist'\)/)
    assert.match(source, /blocker\.overridable/)
  })
})

describe('permissions', () => {
  it('coordinators send to review; reviewers do not', () => {
    assert.equal(can('coordinator', 'send_to_review', 'review'), true)
    assert.equal(can('reviewer', 'send_to_review', 'review'), false)
  })
  it('anyone waives optional items; only admins waive required ones or override', () => {
    assert.equal(can('reviewer', 'waive_optional', 'checklist'), true)
    assert.equal(can('coordinator', 'waive_item', 'checklist'), false)
    assert.equal(can('coordinator', 'override_readiness', 'checklist'), false)
    assert.equal(can('admin', 'override_readiness', 'checklist'), true)
  })
})

describe('permit workspace stage + rail', async () => {
  const { deriveStage, defaultTab } = await import('./permit-workspace')
  const a = (status: string, assignedAt = '2026-03-01T00:00:00Z') => ({ status, assignedAt })
  it('derives stage from status, internal stage and review assignments', () => {
    assert.equal(deriveStage({ status: 'New', internalStage: 'Assembling', assignments: [] }), 'assembling')
    assert.equal(deriveStage({ status: 'New', internalStage: 'InProgress', assignments: [a('ASSIGNED')] }), 'in_review')
    assert.equal(
      deriveStage({ status: 'New', internalStage: 'InProgress', assignments: [a('SENT_BACK', '2026-03-05T00:00:00Z'), a('APPROVED')] }),
      'sent_back'
    )
    assert.equal(deriveStage({ status: 'New', internalStage: 'ReadyToSubmit', assignments: [a('APPROVED')] }), 'ready')
    assert.equal(deriveStage({ status: 'Submitted', internalStage: 'WaitingOnCounty', assignments: [] }), 'submitted')
    assert.equal(deriveStage({ status: 'Issued', internalStage: null, assignments: [] }), 'issued')
    assert.equal(deriveStage({ status: 'Canceled', internalStage: null, assignments: [] }), 'closed')
  })
  it('opens the tab each role needs first', () => {
    assert.equal(defaultTab('in_review', 'reviewer'), 'review')
    assert.equal(defaultTab('in_review', 'coordinator'), 'checklist')
    assert.equal(defaultTab('issued', 'coordinator'), 'inspections')
    assert.equal(defaultTab('submitted', 'admin'), 'overview')
  })
})

describe('override keys are blocker-specific (no carry-over)', () => {
  const source = fs.readFileSync(path.join(process.cwd(), 'lib/readiness-engine.ts'), 'utf8')
  it('item keys carry the blocker type', () => {
    assert.match(source, /`item:\$\{item\.id\}:MISSING_REQUIRED_DOCUMENT`/)
    assert.match(source, /`item:\$\{item\.id\}:UNVERIFIED_REQUIRED_DOCUMENT`/)
    assert.doesNotMatch(source, /key: `item:\$\{item\.id\}`,/)
  })
  it('an expiring-soon override cannot cover an expired policy', () => {
    assert.match(source, /:CONTRACTOR_INSURANCE_EXPIRING_SOON`/)
    assert.match(source, /:CONTRACTOR_INSURANCE_EXPIRED`/)
    assert.match(source, /:CONTRACTOR_LICENSE_EXPIRED`/)
  })
  it('approve re-checks readiness inside the verifying transaction', () => {
    const route = fs.readFileSync(path.join(process.cwd(), 'app/api/permits/[id]/review/route.ts'), 'utf8')
    assert.match(route, /evaluateReadiness\(params\.id, tx\)/)
    assert.match(route, /ApproveRecheckError/)
  })
  it('admin assign uses the same gate as Send to review', () => {
    const route = fs.readFileSync(path.join(process.cwd(), 'app/api/permits/[id]/review/route.ts'), 'utf8')
    const assign = route.slice(route.indexOf('if (body.reviewerId)'), route.indexOf('reviewActionSchema.parse(body)'))
    assert.match(assign, /!readiness\.canSendToReview && !body\.overrideReadiness/)
    assert.match(assign, /alreadyPastReview/)
  })
})

describe('codex review follow-ups', () => {
  it('a failed inspection stays loggable for reinspection', () => {
    const rows = [
      { id: 'a', result: 'PASS', sortOrder: 0 },
      { id: 'b', result: 'FAIL', sortOrder: 1 },
    ]
    assert.equal(nextInspection(rows)?.id, 'b')
  })
  it('readiness counts unresolved comments on reopened (resubmitted) reviews', () => {
    const source = fs.readFileSync(path.join(process.cwd(), 'lib/readiness-engine.ts'), 'utf8')
    const block = source.slice(source.indexOf('reviewAssignments: {'), source.indexOf('readinessOverrides: {'))
    assert.doesNotMatch(block, /status:\s*'SENT_BACK'/)
    assert.match(block, /isResolved: false/)
  })
})

describe('permit attachment checks', () => {
  it('requires a unique name match and never guesses a replacement', async () => {
    const { suggestItem, checkAttachments } = await import('./attachment-check')
    const requirement = { documentName: 'Site Plan', documentCategory: 'Plans', isRequired: true, isMandatoryForSubmission: true, helpText: null }
    const item = { id: 'a', status: 'PENDING', notes: null, requirement, override: null, waiver: null, document: null }
    const doc = { id: 'd', category: 'Plans', fileName: 'Site_Plan.pdf', status: 'Pending', isVerified: false,
      fileSize: 12, versionTag: null, notes: null, linkedItem: 'Site Plan', uploadedAt: '', uploadedByName: 'QA' }
    const linked = { ...item, status: 'UPLOADED', document: doc }
    assert.equal(suggestItem(doc.fileName, [item]), item)
    assert.equal(suggestItem(doc.fileName, [item, item]), undefined)
    assert.equal(suggestItem(doc.fileName, [linked]), undefined)
    assert.equal(checkAttachments([linked], [doc]).rows[0].issue, 'Awaiting review')
    assert.equal(checkAttachments([linked], []).missing, 1)
    for (const change of [{ status: 'Rejected' }, { category: 'Other' }, { fileSize: 0 }]) {
      assert.equal(checkAttachments([linked], [{ ...doc, ...change }]).missing, 1)
    }
    assert.equal(checkAttachments([{ ...item, status: 'WAIVED' }], []).required, 0)
    assert.equal(checkAttachments([item], [{ ...doc, linkedItem: null }]).unlinked.length, 1)
  })

  it('requires per-file consent and rejects unsupported bytes and approval decisions', async () => {
    const { reviewRequest, reviewMimeType, reviewResult } = await import('./permit-analysis')
    const input = { permitId: 'p', itemId: 'i', documentId: 'd', permitType: 'Building', requirementName: 'Plans' }
    assert.equal(reviewRequest.safeParse(input).success, false)
    assert.equal(reviewRequest.safeParse({ ...input, consent: false }).success, false)
    assert.equal(reviewRequest.safeParse({ ...input, consent: true }).success, true)
    assert.equal(reviewMimeType(Buffer.from('wrong format')), null)
    assert.equal(reviewMimeType(Buffer.from('%PDF-1.4')), 'application/pdf')
    assert.equal(reviewResult.safeParse({ assessment: 'approved', explanation: 'Trust me', checks: [] }).success, false)
  })
})
