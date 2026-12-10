import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { checkSchoolBrandRateLimit } from '@/lib/rate-limit'
import { getCachedPublicSchoolBrand, setCachedPublicSchoolBrand } from '@/lib/school-brand-cache'
import type { PublicSchoolBrand } from '@/lib/school-brand-cache'

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code')?.toUpperCase() ?? ''
  if (!/^SCH[A-Z2-9]{6}$/.test(code)) {
    return NextResponse.json({ found: false }, { status: 400 })
  }
  const limit = await checkSchoolBrandRateLimit(request)
  if (!limit.allowed) {
    return NextResponse.json({ found: false }, {
      status: 429,
      headers: { 'Retry-After': String(limit.retryAfterSecs ?? 600) },
    })
  }

  const cached = await getCachedPublicSchoolBrand(code)
  if (cached) return NextResponse.json(cached)

  const school = await prisma.school.findUnique({
    where: { schoolCode: code },
    select: { name: true, logoUrl: true, status: true, loginBrandingEnabled: true },
  })
  const result: PublicSchoolBrand = school && school.loginBrandingEnabled && ['TRIAL', 'ACTIVE'].includes(school.status)
    ? { found: true, name: school.name, logoUrl: school.logoUrl }
    : { found: false }
  await setCachedPublicSchoolBrand(code, result)
  return NextResponse.json(result)
}
