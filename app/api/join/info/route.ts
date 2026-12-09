import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { checkJoinInfoRateLimit } from '@/lib/rate-limit'
import { resolveJoinTarget, type SchoolJoinRole } from '@/lib/school-join'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const limit = await checkJoinInfoRateLimit(request)
  if (!limit.allowed) {
    return NextResponse.json({ valid: false }, {
      status: 429,
      headers: { 'Retry-After': String(limit.retryAfterSecs ?? 600) },
    })
  }

  const params = request.nextUrl.searchParams
  const token = params.get('token') ?? undefined
  const schoolCode = params.get('code') ?? undefined
  const roleValue = params.get('role')
  const role = roleValue === 'STUDENT' || roleValue === 'TEACHER'
    ? roleValue as SchoolJoinRole
    : undefined

  try {
    const target = await resolveJoinTarget({ token, schoolCode, role })
    const response: {
      valid: true
      role: SchoolJoinRole
      school: { name: string; logoUrl: string | null }
      section?: { grade: string; label: string }
      sections?: Array<{ id: string; grade: string; label: string }>
    } = {
      valid: true,
      role: target.role,
      school: { name: target.school.name, logoUrl: target.school.logoUrl },
    }

    if (target.role === 'STUDENT') {
      if (target.invite?.sectionId !== null && target.invite?.sectionId !== undefined) {
        const activeYear = await prisma.academicYear.findFirst({
          where: { schoolId: target.school.id, status: 'ACTIVE' },
          select: { id: true },
        })
        const section = activeYear
          ? await prisma.schoolSection.findFirst({
              where: {
                id: target.invite.sectionId,
                schoolId: target.school.id,
                academicYearId: activeYear.id,
              },
              select: { grade: true, label: true },
            })
          : null
        if (!section) return NextResponse.json({ valid: false })
        response.section = section
      } else {
        const activeYear = await prisma.academicYear.findFirst({
          where: { schoolId: target.school.id, status: 'ACTIVE' },
          select: { id: true },
        })
        const sections = activeYear
          ? await prisma.schoolSection.findMany({
              where: { schoolId: target.school.id, academicYearId: activeYear.id },
              select: { id: true, grade: true, label: true },
              orderBy: [{ grade: 'asc' }, { label: 'asc' }],
            })
          : []
        response.sections = sections.map((section) => ({
          id: section.id.toString(),
          grade: section.grade,
          label: section.label,
        }))
      }
    }

    return NextResponse.json(response, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    })
  } catch (error) {
    console.error('[GET /api/join/info] Invalid join target:', error)
    return NextResponse.json({ valid: false })
  }
}
