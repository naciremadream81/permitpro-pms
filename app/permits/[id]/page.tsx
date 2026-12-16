/**
 * Permit Detail Page — permit workspace (design handoff 01_permit_detail, v4)
 *
 * Tabbed main column + sticky readiness rail. Everything the rail shows is
 * loaded here, including the readiness evaluation, so the rail's blockers are
 * the same list the server enforces. Client mutations call router.refresh().
 */

import { notFound, redirect } from 'next/navigation'
import { AppLayout } from '@/components/layout/app-layout'
import { PermitWorkspace } from './permit-workspace'
import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth-helpers'
import { normalizeRole } from '@/lib/permissions'
import { blockersForApprove, evaluateReadiness } from '@/lib/readiness-engine'
import { resolveReviewerForJurisdiction } from '@/lib/review-routing'
import { listReviewerOptions } from '@/lib/jurisdiction-settings'
import { parseTab, type WorkspaceData } from '@/lib/permit-workspace'

const ACTIVITY_LIMIT = 50

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null
}

function photoCount(raw: string): number {
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.length : 0
  } catch {
    return 0
  }
}

async function loadWorkspace(id: string): Promise<Omit<WorkspaceData, 'viewer'> | null> {
  const permit = await prisma.permitPackage.findUnique({
    where: { id },
    include: {
      customer: { select: { id: true, name: true } },
      contractor: { select: { id: true, companyName: true } },
      jurisdiction: {
        select: {
          id: true,
          name: true,
          countyCode: true,
          mhTargetDays: true,
          permitLifeDays: true,
          exportProfiles: { select: { name: true, isDefault: true }, orderBy: { isDefault: 'desc' } },
        },
      },
      documents: {
        include: { uploadedByUser: { select: { name: true } } },
        orderBy: { uploadedAt: 'desc' },
      },
      tasks: { orderBy: [{ status: 'asc' }, { dueDate: 'asc' }] },
      activityLogs: {
        include: { user: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: ACTIVITY_LIMIT,
      },
      checklistItems: {
        include: {
          requirement: {
            select: {
              documentName: true,
              documentCategory: true,
              helpText: true,
              isRequired: true,
              isMandatoryForSubmission: true,
              order: true,
            },
          },
          document: { select: { id: true, fileName: true, status: true, isVerified: true } },
        },
        orderBy: [{ requirement: { order: 'asc' } }],
      },
      reviewAssignments: {
        include: {
          reviewer: { select: { id: true, name: true } },
          comments: {
            include: { author: { select: { name: true } } },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { assignedAt: 'desc' },
      },
      inspections: { orderBy: { sortOrder: 'asc' } },
      readinessOverrides: {
        where: { revokedAt: null, checklistItemId: { not: null } },
        include: { createdBy: { select: { name: true } } },
      },
      _count: { select: { activityLogs: true } },
    },
  })
  if (!permit) return null

  const [readiness, routedReviewer, reviewerOptions] = await Promise.all([
    evaluateReadiness(id),
    resolveReviewerForJurisdiction(permit.jurisdictionId),
    listReviewerOptions(),
  ])

  const waiverUserIds = Array.from(
    new Set(permit.checklistItems.map((i) => i.waivedBy).filter((v): v is string => !!v))
  )
  const waiverUsers = waiverUserIds.length
    ? await prisma.user.findMany({ where: { id: { in: waiverUserIds } }, select: { id: true, name: true } })
    : []
  const userName = new Map(waiverUsers.map((u) => [u.id, u.name]))
  const itemName = new Map(permit.checklistItems.map((i) => [i.id, i.requirement.documentName]))
  const itemByDoc = new Map(
    permit.checklistItems.filter((i) => i.documentId).map((i) => [i.documentId!, i.requirement.documentName])
  )
  const overrideByItem = new Map(permit.readinessOverrides.map((o) => [o.checklistItemId!, o]))

  return {
    permit: {
      id: permit.id,
      projectName: permit.projectName,
      projectAddress: permit.projectAddress,
      permitType: permit.permitType,
      permitNumber: permit.permitNumber,
      status: permit.status,
      internalStage: permit.internalStage,
      billingStatus: permit.billingStatus,
      openedDate: permit.openedDate.toISOString(),
      targetIssueDate: iso(permit.targetIssueDate),
      submittedAt: iso(permit.submittedAt),
      issuedAt: iso(permit.issuedAt),
      lapsesAt: iso(permit.lapsesAt),
      county: permit.county,
      jurisdictionId: permit.jurisdictionId,
      jurisdictionNotes: permit.jurisdictionNotes,
      billingNotes: permit.billingNotes,
      customer: permit.customer,
      contractor: permit.contractor,
      jurisdiction: permit.jurisdiction
        ? {
            id: permit.jurisdiction.id,
            name: permit.jurisdiction.name,
            countyCode: permit.jurisdiction.countyCode,
            mhTargetDays: permit.jurisdiction.mhTargetDays,
            permitLifeDays: permit.jurisdiction.permitLifeDays,
          }
        : null,
    },
    checklist: permit.checklistItems.map((item) => {
      const override = overrideByItem.get(item.id)
      return {
        id: item.id,
        status: item.status,
        notes: item.notes,
        requirement: {
          documentName: item.requirement.documentName,
          documentCategory: item.requirement.documentCategory,
          helpText: item.requirement.helpText,
          isRequired: item.requirement.isRequired,
          isMandatoryForSubmission: item.requirement.isMandatoryForSubmission,
        },
        document: item.document,
        waiver:
          item.waiverReason && (item.status === 'WAIVED' || item.status === 'NOT_APPLICABLE')
            ? {
                reason: item.waiverReason,
                byName: (item.waivedBy && userName.get(item.waivedBy)) || 'an admin',
                at: iso(item.waivedAt),
              }
            : null,
        override: override
          ? {
              id: override.id,
              reason: override.reason,
              byName: override.createdBy.name,
              at: override.createdAt.toISOString(),
            }
          : null,
      }
    }),
    readiness: {
      isReady: readiness.isReady,
      canSendToReview: readiness.canSendToReview,
      checklistPct: readiness.checklistPct,
      mandatoryDone: readiness.mandatoryDone,
      mandatoryTotal: readiness.mandatoryTotal,
      blockers: readiness.blockers,
      overridden: readiness.overridden.map((o) => ({ ...o, createdAt: o.createdAt.toISOString() })),
      warnings: readiness.warnings,
      approveBlockerCount: blockersForApprove(readiness).length,
    },
    assignments: permit.reviewAssignments.map((a) => ({
      id: a.id,
      status: a.status,
      assignedAt: a.assignedAt.toISOString(),
      startedAt: iso(a.startedAt),
      dueDate: iso(a.dueDate),
      completedAt: iso(a.completedAt),
      reviewer: a.reviewer,
    })),
    comments: permit.reviewAssignments
      .flatMap((a) => a.comments)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((c) => ({
        id: c.id,
        body: c.body,
        isResolved: c.isResolved,
        createdAt: c.createdAt.toISOString(),
        resolvedAt: iso(c.resolvedAt),
        authorName: c.author.name,
        onItem: c.checklistItemId ? itemName.get(c.checklistItemId) ?? null : null,
      })),
    routedReviewer,
    reviewerOptions: reviewerOptions
      .filter((r) => !r.isOut)
      .map((r) => ({ id: r.id, name: r.name, queueCount: r.queueCount })),
    inspections: permit.inspections.map((i) => ({
      id: i.id,
      type: i.type,
      sortOrder: i.sortOrder,
      scheduledAt: iso(i.scheduledAt),
      inspector: i.inspector,
      result: i.result,
      notes: i.notes,
      photoCount: photoCount(i.photoPaths),
      loggedAt: iso(i.loggedAt),
    })),
    documents: permit.documents.map((d) => ({
      id: d.id,
      fileName: d.fileName,
      category: d.category,
      versionTag: d.versionTag,
      uploadedAt: d.uploadedAt.toISOString(),
      fileSize: d.fileSize,
      status: d.status,
      isVerified: d.isVerified,
      notes: d.notes,
      uploadedByName: d.uploadedByUser.name,
      linkedItem: itemByDoc.get(d.id) ?? null,
    })),
    tasks: permit.tasks.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      status: t.status,
      assignedTo: t.assignedTo,
      dueDate: iso(t.dueDate),
      priority: t.priority,
    })),
    activity: permit.activityLogs.map((log) => ({
      id: log.id,
      description: log.description,
      createdAt: log.createdAt.toISOString(),
      actorName: log.user?.name ?? 'System',
    })),
    activityTotal: permit._count.activityLogs,
    exportProfileName: permit.jurisdiction?.exportProfiles[0]?.name ?? null,
    now: new Date().toISOString(),
  }
}

export default async function PermitDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string }>
}) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams])

  const session = await getSession()
  if (!session?.user?.id) redirect('/login')
  let role: WorkspaceData['viewer']['role']
  try {
    role = normalizeRole(session.user.role)
  } catch {
    redirect('/login')
  }

  const data = await loadWorkspace(id)
  if (!data) notFound()

  return (
    <AppLayout>
      <PermitWorkspace
        data={{ ...data, viewer: { id: session.user.id, name: session.user.name ?? '', role } }}
        initialTab={parseTab(tab)}
      />
    </AppLayout>
  )
}
