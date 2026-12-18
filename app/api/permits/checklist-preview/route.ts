import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth-helpers'
import { prisma } from '@/lib/prisma'
import { requirementAppliesToPermitType } from '@/lib/checklist-engine'
import { resolvePermitCounty } from '@/lib/permit-county'
import { permitTypeEnum } from '@/lib/validations'

export async function GET(request: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const params = request.nextUrl.searchParams
  const type = permitTypeEnum.safeParse(params.get('permitType'))
  const location = await resolvePermitCounty(prisma, { county: params.get('county') ?? '' })
  if (!type.success || !location?.jurisdictionId) {
    return NextResponse.json({ error: 'Invalid county or permit type' }, { status: 400 })
  }
  const requirements = await prisma.requirement.findMany({
    where: { jurisdictionId: location.jurisdictionId, isActive: true },
    select: { id: true, documentName: true, permitTypes: true, isRequired: true, helpText: true },
    orderBy: { order: 'asc' },
  })
  return NextResponse.json({
    data: requirements.filter(r => requirementAppliesToPermitType(r.permitTypes, type.data)),
  })
}
