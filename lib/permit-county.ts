import type { Prisma } from '@prisma/client'
import { FL_COUNTIES } from './counties-seed-data'

export function floridaCounty(value: string) {
  const name = value.trim().replace(/\s+County$/i, '').replace(/^Saint /i, 'St. ')
  return FL_COUNTIES.find(c => c.name.toLowerCase() === name.toLowerCase())
}

// Resolve both form submissions (county name) and Overview edits (jurisdiction ID).
// An explicitly selected jurisdiction must never silently switch to another county.
export async function resolvePermitCounty(
  db: Pick<Prisma.TransactionClient, 'jurisdiction'>,
  input: { county?: string; jurisdictionId?: string }
) {
  if (input.county === undefined && input.jurisdictionId === undefined) return {}
  const county = floridaCounty(input.county ?? '')
  if (!input.jurisdictionId && !county) return null
  const jurisdiction = await db.jurisdiction.findFirst({
    where: {
      isActive: true,
      ...(input.jurisdictionId ? { id: input.jurisdictionId } : { state: 'FL', countyCode: county!.code }),
    },
    select: { id: true, countyCode: true, state: true },
  })
  if (!jurisdiction) return null
  const matched = jurisdiction.state === 'FL'
    ? FL_COUNTIES.find(c => c.code === jurisdiction.countyCode)
    : undefined
  if (input.county && (!county || matched?.code !== county.code)) return null
  return { jurisdictionId: jurisdiction.id, county: matched?.name ?? input.county }
}
