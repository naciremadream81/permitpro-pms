/**
 * Review Assignment API
 *
 * GET  — list review assignments for a package
 * POST — assign a reviewer (ADMIN only) or take an action:
 *        send / resubmit (coordinator → jurisdiction default reviewer),
 *        start / approve / send_back (reviewer)
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSession, ForbiddenError } from '@/lib/auth-helpers'
import { enforce, normalizeRole } from '@/lib/permissions'
import { prisma } from '@/lib/prisma'
import { reviewAssignSchema, reviewActionSchema } from '@/lib/validations'
import { blockersForApprove, evaluateReadiness, type ReadinessResult } from '@/lib/readiness-engine'
import { resolveReviewerForJurisdiction } from '@/lib/review-routing'
import { syncChecklistItemsForDocumentVerification } from '@/lib/checklist-engine'

class ReviewConflictError extends Error {}

class ApproveRecheckError extends Error {
  constructor(public result: ReadinessResult) {
    super('Approve re-check failed')
  }
}

/** Packages past internal review can't be sent, resubmitted or assigned again. */
function alreadyPastReview(permit: { internalStage: string | null; status: string }): string | null {
  if (
    permit.internalStage === 'ReadyToSubmit' ||
    permit.internalStage === 'WaitingOnCounty' ||
    ['Submitted', 'Issued', 'Inspections', 'FinaledClosed', 'Canceled'].includes(permit.status)
  ) {
    return 'Package has already passed review'
  }
  return null
}

export async function GET(_request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const assignments = await prisma.reviewAssignment.findMany({
      where: { packageId: params.id },
      include: {
        reviewer: { select: { id: true, name: true, email: true } },
        comments: {
          include: {
            author: { select: { id: true, name: true } },
            document: { select: { id: true, fileName: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { assignedAt: 'desc' },
    })

    return NextResponse.json({ data: assignments })
  } catch (error) {
    console.error('GET /api/permits/[id]/review:', error)
    return NextResponse.json({ error: 'Failed to fetch review assignments' }, { status: 500 })
  }
}

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const role = normalizeRole(session.user?.role)
    const body = await request.json()

    const permit = await prisma.permitPackage.findUnique({ where: { id: params.id } })
    if (!permit) return NextResponse.json({ error: 'Permit not found' }, { status: 404 })

    // ── Assign reviewer ──────────────────────────────────────────────────
    if (body.reviewerId) {
      enforce(role, 'assign_reviewer', 'review')

      const data = reviewAssignSchema.parse(body)

      const stageError = alreadyPastReview(permit)
      if (stageError) return NextResponse.json({ error: stageError }, { status: 409 })
      const inFlightAssign = await prisma.reviewAssignment.findFirst({
        where: { packageId: params.id, status: { in: ['ASSIGNED', 'IN_REVIEW'] } },
      })
      if (inFlightAssign) {
        return NextResponse.json({ error: 'Package is already in review' }, { status: 409 })
      }

      // Same gate as Send to review (unless admin overrides): gate blockers
      // must be clear; unverified uploads and comments are the reviewer's.
      const readiness = await evaluateReadiness(params.id)
      if (!readiness.canSendToReview && !body.overrideReadiness) {
        return NextResponse.json(
          {
            error: 'Package is not ready for review',
            blockers: readiness.blockers.filter((b) => b.gate),
            warnings: readiness.warnings,
          },
          { status: 422 }
        )
      }

      if (body.overrideReadiness) {
        enforce(role, 'override_readiness', 'checklist')
        await prisma.activityLog.create({
          data: {
            permitPackageId: params.id,
            userId: session.user.id,
            activityType: 'ReadinessOverridden',
            description: `Readiness gate overridden by admin`,
            metadata: JSON.stringify({ reason: body.overrideReason, blockers: readiness.blockers }),
          },
        })
      }

      const assignment = await prisma.reviewAssignment.create({
        data: {
          packageId: params.id,
          reviewerId: data.reviewerId,
          dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
          status: 'ASSIGNED',
        },
        include: {
          reviewer: { select: { id: true, name: true, email: true } },
        },
      })

      // Keep the package in progress while review is outstanding.
      // ReadyToSubmit is set only on approve (after readiness re-check) or via
      // the status route — never at assign time.
      await prisma.permitPackage.update({
        where: { id: params.id },
        data: { internalStage: 'InProgress', lastActivityAt: new Date() },
      })

      await prisma.activityLog.create({
        data: {
          permitPackageId: params.id,
          userId: session.user.id,
          activityType: 'ReviewAssigned',
          description: `Review assigned to ${assignment.reviewer.name}`,
          metadata: JSON.stringify({ assignmentId: assignment.id, reviewerId: data.reviewerId }),
        },
      })

      return NextResponse.json({ data: assignment }, { status: 201 })
    }

    // ── Reviewer actions: start / approve / send_back ────────────────────
    const { action, note } = reviewActionSchema.parse(body)

    // ── Coordinator actions: send / resubmit ─────────────────────────────
    if (action === 'send' || action === 'resubmit') {
      enforce(role, 'send_to_review', 'review')

      const stageError = alreadyPastReview(permit)
      if (stageError) return NextResponse.json({ error: stageError }, { status: 409 })

      const inFlight = await prisma.reviewAssignment.findFirst({
        where: { packageId: params.id, status: { in: ['ASSIGNED', 'IN_REVIEW'] } },
      })
      if (inFlight) {
        return NextResponse.json({ error: 'Package is already in review' }, { status: 409 })
      }

      // Gate items (missing/wrong documents, credentials, setup) must be clear
      // or overridden. Unverified uploads and open comments are the reviewer's.
      const readiness = await evaluateReadiness(params.id)
      if (!readiness.canSendToReview) {
        return NextResponse.json(
          {
            error: 'Package is not ready for review',
            blockers: readiness.blockers.filter((b) => b.gate),
            warnings: readiness.warnings,
            checklistPct: readiness.checklistPct,
          },
          { status: 422 }
        )
      }

      if (action === 'resubmit') {
        const sentBack = await prisma.reviewAssignment.findFirst({
          where: { packageId: params.id, status: 'SENT_BACK' },
          include: { reviewer: { select: { id: true, name: true } } },
          orderBy: { assignedAt: 'desc' },
        })
        if (!sentBack) {
          return NextResponse.json(
            { error: 'No sent-back review to resubmit' },
            { status: 404 }
          )
        }
        const reopened = await prisma.$transaction(async (tx) => {
          const raced = await tx.reviewAssignment.findFirst({
            where: { packageId: params.id, status: { in: ['ASSIGNED', 'IN_REVIEW'] } },
          })
          if (raced) throw new ReviewConflictError('Package is already in review')
          const updated = await tx.reviewAssignment.update({
            where: { id: sentBack.id },
            data: { status: 'ASSIGNED', completedAt: null, startedAt: null },
            include: { reviewer: { select: { id: true, name: true, email: true } } },
          })
          await tx.permitPackage.update({
            where: { id: params.id },
            data: { internalStage: 'InProgress', lastActivityAt: new Date() },
          })
          await tx.activityLog.create({
            data: {
              permitPackageId: params.id,
              userId: session.user.id,
              activityType: 'ReviewAssigned',
              description: `Resubmitted for review to ${sentBack.reviewer.name}`,
              metadata: JSON.stringify({ assignmentId: sentBack.id, resubmit: true }),
            },
          })
          return updated
        })
        return NextResponse.json({ data: reopened })
      }

      const reviewer = await resolveReviewerForJurisdiction(permit.jurisdictionId)
      if (!reviewer) {
        return NextResponse.json(
          {
            error:
              'No reviewer available for this jurisdiction. An admin must pick a reviewer on the permit.',
            code: 'NO_DEFAULT_REVIEWER',
          },
          { status: 409 }
        )
      }

      const created = await prisma.$transaction(async (tx) => {
        // Re-check inside the write transaction so a double-click can't
        // create two active reviews (SQLite serializes write transactions).
        const raced = await tx.reviewAssignment.findFirst({
          where: { packageId: params.id, status: { in: ['ASSIGNED', 'IN_REVIEW'] } },
        })
        if (raced) throw new ReviewConflictError('Package is already in review')
        const assignment = await tx.reviewAssignment.create({
          data: { packageId: params.id, reviewerId: reviewer.id, status: 'ASSIGNED' },
          include: { reviewer: { select: { id: true, name: true, email: true } } },
        })
        await tx.permitPackage.update({
          where: { id: params.id },
          data: { internalStage: 'InProgress', lastActivityAt: new Date() },
        })
        await tx.activityLog.create({
          data: {
            permitPackageId: params.id,
            userId: session.user.id,
            activityType: 'ReviewAssigned',
            description: `Sent to review: ${reviewer.name} (${reviewer.source} reviewer)`,
            metadata: JSON.stringify({
              assignmentId: assignment.id,
              reviewerId: reviewer.id,
              source: reviewer.source,
            }),
          },
        })
        return assignment
      })

      return NextResponse.json({ data: created }, { status: 201 })
    }

    // Find the active assignment for this reviewer
    const assignment = await prisma.reviewAssignment.findFirst({
      where: {
        packageId: params.id,
        reviewerId: session.user.id,
        status: { in: ['ASSIGNED', 'IN_REVIEW'] },
      },
      include: { comments: { where: { isResolved: false } } },
    })

    // Admins can act on any assignment
    const adminAssignment =
      role === 'admin'
        ? await prisma.reviewAssignment.findFirst({
            where: { packageId: params.id, status: { in: ['ASSIGNED', 'IN_REVIEW'] } },
            include: { comments: { where: { isResolved: false } } },
            orderBy: { assignedAt: 'desc' },
          })
        : null

    const activeAssignment = assignment || adminAssignment

    if (!activeAssignment) {
      return NextResponse.json({ error: 'No active review assignment found' }, { status: 404 })
    }

    enforce(role, action === 'start' ? 'start_review' : action === 'approve' ? 'approve' : 'send_back', 'review')

    // Approve straight from ASSIGNED is allowed (the v4 rail has no separate
    // Start step); stamp startedAt so review-time reports stay accurate.
    if (action === 'approve' && !activeAssignment.startedAt) {
      await prisma.reviewAssignment.update({
        where: { id: activeAssignment.id },
        data: { startedAt: new Date() },
      })
    }

    if (action === 'start') {
      const updated = await prisma.reviewAssignment.update({
        where: { id: activeAssignment.id },
        data: { status: 'IN_REVIEW', startedAt: new Date() },
      })

      await prisma.activityLog.create({
        data: {
          permitPackageId: params.id,
          userId: session.user.id,
          activityType: 'ReviewStarted',
          description: 'Review started',
        },
      })

      return NextResponse.json({ data: updated })
    }

    if (action === 'approve') {
      // Re-check readiness at approve time — docs may have been removed or
      // unverified after the assignment-time check. Uploaded (non-rejected)
      // required documents don't block: Approve verifies them below.
      const readiness = await evaluateReadiness(params.id)
      const approveBlockers = blockersForApprove(readiness)
      if (approveBlockers.length > 0) {
        return NextResponse.json(
          {
            error: 'Package is no longer ready for submission',
            blockers: approveBlockers,
            warnings: readiness.warnings,
            checklistPct: readiness.checklistPct,
          },
          { status: 422 }
        )
      }

      // Bulk-verify the uploaded required documents the reviewer just approved.
      const toVerify = readiness.blockers.filter(
        (b) => b.type === 'UNVERIFIED_REQUIRED_DOCUMENT' && b.autoVerifiable && b.documentId
      )
      // Verify, re-check and approve in one transaction: if the re-check
      // fails, the document verifications roll back with it.
      let updated
      try {
        updated = await prisma.$transaction(async (tx) => {
          for (const blocker of toVerify) {
            await tx.permitDocument.update({
              where: { id: blocker.documentId! },
              data: { isVerified: true, status: 'Verified' },
            })
            await syncChecklistItemsForDocumentVerification(blocker.documentId!, true, tx)
          }
          const recheck = await evaluateReadiness(params.id, tx)
          if (!recheck.isReady) throw new ApproveRecheckError(recheck)
          return tx.reviewAssignment.update({
            where: { id: activeAssignment.id },
            data: { status: 'APPROVED', completedAt: new Date() },
          })
        })
      } catch (err) {
        if (err instanceof ApproveRecheckError) {
          return NextResponse.json(
            {
              error: 'Package is no longer ready for submission',
              blockers: err.result.blockers,
              warnings: err.result.warnings,
              checklistPct: err.result.checklistPct,
            },
            { status: 422 }
          )
        }
        throw err
      }

      await prisma.permitPackage.update({
        where: { id: params.id },
        data: { internalStage: 'ReadyToSubmit', lastActivityAt: new Date() },
      })

      await prisma.activityLog.create({
        data: {
          permitPackageId: params.id,
          userId: session.user.id,
          activityType: 'ReviewApproved',
          description: note
            ? `Review approved: ${note}`
            : 'Review approved — package ready for county submission',
        },
      })

      return NextResponse.json({ data: updated })
    }

    if (action === 'send_back') {
      if (!note || note.trim().length < 5) {
        return NextResponse.json(
          { error: 'A note is required when sending a package back for corrections' },
          { status: 400 }
        )
      }

      const updated = await prisma.reviewAssignment.update({
        where: { id: activeAssignment.id },
        data: { status: 'SENT_BACK', completedAt: new Date() },
      })

      // Create a review comment from the send-back note
      await prisma.reviewComment.create({
        data: {
          assignmentId: activeAssignment.id,
          authorId: session.user.id,
          body: note,
        },
      })

      await prisma.permitPackage.update({
        where: { id: params.id },
        data: { internalStage: 'InProgress', lastActivityAt: new Date() },
      })

      await prisma.activityLog.create({
        data: {
          permitPackageId: params.id,
          userId: session.user.id,
          activityType: 'ReviewSentBack',
          description: `Package sent back for corrections: ${note}`,
        },
      })

      return NextResponse.json({ data: updated })
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  } catch (error) {
    if (error instanceof ReviewConflictError)
      return NextResponse.json({ error: error.message }, { status: 409 })
    if (error instanceof ForbiddenError)
      return NextResponse.json({ error: error.message }, { status: 403 })
    if (error instanceof Error && error.name === 'ZodError')
      return NextResponse.json({ error: 'Validation error', details: error }, { status: 400 })
    console.error('POST /api/permits/[id]/review:', error)
    return NextResponse.json({ error: 'Failed to process review action' }, { status: 500 })
  }
}
