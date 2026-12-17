/**
 * Seeds all 67 Florida counties with the default permit checklists from
 * lib/counties-seed-data.ts.
 *
 * Additive and idempotent: it creates what is missing and never updates or
 * deletes existing jurisdictions, requirements or permit types, so it is safe
 * to run against a production database (including on every deploy).
 *
 * Used by POST /api/admin/counties/seed, prisma/seed.ts and
 * scripts/seed-counties.ts (`npm run db:seed:counties`).
 */

import type { DocumentCategory, PrismaClient } from '@prisma/client'
import { FL_COUNTIES, DEFAULT_REQUIREMENTS, DEFAULT_PERMIT_TYPES } from './counties-seed-data'

export type SeedCountiesResult = {
  batchId: string
  totalCounties: number
  totalRequirements: number
  skippedCount: number
  errors: string[]
}

/** `actorId` is a User id, or "system" for scripted runs. */
export async function seedFloridaCounties(
  prisma: PrismaClient,
  actorId: string
): Promise<SeedCountiesResult> {
  // 1. Ensure the PermitTypeDefinition table is populated
  for (const pt of DEFAULT_PERMIT_TYPES) {
    await prisma.permitTypeDefinition.upsert({
      where: { code: pt.code },
      update: {},
      create: {
        code: pt.code,
        label: pt.label,
        description: pt.description,
        isBuiltIn: true,
        order: pt.order,
        createdBy: actorId,
      },
    })
  }

  // 2. Record the batch for auditability
  const batch = await prisma.seedBatch.create({
    data: {
      triggeredBy: actorId,
      description: `Bulk seed of all ${FL_COUNTIES.length} Florida counties`,
      status: 'RUNNING',
    },
  })

  let totalRequirements = 0
  let skippedCount = 0
  const errors: string[] = []

  // 3. Each county: upsert the jurisdiction, add any missing requirements
  for (const county of FL_COUNTIES) {
    try {
      const jurisdiction = await prisma.jurisdiction.upsert({
        where: { countyCode: county.code },
        update: {},
        create: {
          name: `${county.name} County`,
          countyCode: county.code,
          state: 'FL',
          isActive: true,
        },
      })

      for (const req of DEFAULT_REQUIREMENTS) {
        const permitTypesJson = JSON.stringify(req.permitTypes)

        const existing = await prisma.requirement.findFirst({
          where: {
            jurisdictionId: jurisdiction.id,
            documentName: req.documentName,
            permitTypes: permitTypesJson,
          },
          select: { id: true },
        })
        if (existing) {
          skippedCount++
          continue
        }

        const created = await prisma.requirement.create({
          data: {
            jurisdictionId: jurisdiction.id,
            documentName: req.documentName,
            documentCategory: req.documentCategory as DocumentCategory,
            permitTypes: permitTypesJson,
            isRequired: req.isRequired,
            isMandatoryForSubmission: req.isMandatoryForSubmission,
            description: req.description ?? null,
            helpText: req.helpText ?? null,
            order: req.order,
            isActive: true,
          },
        })

        await prisma.requirementChangeLog.create({
          data: {
            requirementId: created.id,
            changedBy: actorId,
            seedBatchId: batch.id,
            action: 'CREATED',
            snapshot: JSON.stringify(created),
          },
        })

        totalRequirements++
      }
    } catch (err) {
      errors.push(`${county.code}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  // 4. Finalize the batch
  const finalStatus = errors.length > 0 && totalRequirements === 0 ? 'FAILED' : 'COMPLETED'
  await prisma.seedBatch.update({
    where: { id: batch.id },
    data: {
      status: finalStatus,
      totalCounties: FL_COUNTIES.length,
      totalRequirements,
      skippedCount,
      completedAt: new Date(),
      errorMessage: errors.length > 0 ? errors.slice(0, 5).join('; ') : null,
    },
  })

  return {
    batchId: batch.id,
    totalCounties: FL_COUNTIES.length,
    totalRequirements,
    skippedCount,
    errors,
  }
}
