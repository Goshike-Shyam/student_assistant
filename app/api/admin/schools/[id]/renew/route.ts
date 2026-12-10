import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { parsePositiveId, requirePlatformAdmin } from '@/lib/admin-school-api'

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, context: RouteContext) {
  const access = await requirePlatformAdmin()
  if (access.response) return access.response
  const { id } = await context.params
  const schoolId = parsePositiveId(id)
  if (!schoolId) return NextResponse.json({ error: 'School not found' }, { status: 404 })

  let maxStudents: number | undefined
  try {
    const body: unknown = await request.json()
    if (body && typeof body === 'object' && !Array.isArray(body) && 'maxStudents' in body) {
      const value = (body as { maxStudents: unknown }).maxStudents
      if (!Number.isInteger(value) || Number(value) < 1) {
        return NextResponse.json({ error: 'Maximum students must be a positive whole number.' }, { status: 400 })
      }
      maxStudents = Number(value)
    }
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  try {
    const result = await prisma.$transaction(async (tx) => {
      const licence = await tx.schoolLicence.findUnique({ where: { schoolId } })
      if (!licence) return null
      const base = licence.endsAt && licence.endsAt > new Date() ? licence.endsAt : new Date()
      const endsAt = new Date(base)
      endsAt.setMonth(endsAt.getMonth() + 12)
      const updated = await tx.schoolLicence.update({
        where: { schoolId },
        data: {
          plan: 'LICENCE',
          endsAt,
          maxStudents: maxStudents ?? licence.maxStudents,
        },
        select: { endsAt: true, maxStudents: true },
      })
      await tx.school.update({ where: { id: schoolId }, data: { status: 'ACTIVE' } })
      return updated
    })
    if (!result) return NextResponse.json({ error: 'School licence not found' }, { status: 404 })
    logSchoolAudit({
      actorType: 'PLATFORM_ADMIN',
      actorId: access.session.adminId,
      schoolId,
      action: 'SCHOOL_LICENCE_RENEWED',
      meta: { endsAt: result.endsAt?.toISOString() ?? null, maxStudents: result.maxStudents },
    })
    return NextResponse.json({ endsAt: result.endsAt?.toISOString() ?? null, maxStudents: result.maxStudents })
  } catch (error) {
    console.error('[POST /api/admin/schools/:id/renew] Failed:', error)
    return NextResponse.json({ error: 'Could not renew school licence.' }, { status: 500 })
  }
}
