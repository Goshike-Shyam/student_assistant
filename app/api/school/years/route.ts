import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'

export async function GET(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const years = await prisma.academicYear.findMany({
    where: { schoolId: guarded.context.schoolId },
    orderBy: { startDate: 'desc' },
  })
  return NextResponse.json(years.map((year) => ({ ...year, id: year.id.toString(), schoolId: undefined })))
}

export async function POST(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  let body: Record<string, unknown>
  try {
    const value: unknown = await request.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid')
    body = value as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const startValue = body.start ?? body.startDate
  const endValue = body.end ?? body.endDate
  if (
    typeof body.label !== 'string' || !body.label.trim() || body.label.trim().length > 20 ||
    typeof startValue !== 'string' || typeof endValue !== 'string' ||
    !Number.isFinite(Date.parse(startValue)) || !Number.isFinite(Date.parse(endValue)) ||
    new Date(endValue) <= new Date(startValue)
  ) {
    return NextResponse.json({ error: 'Provide a label and valid start/end dates' }, { status: 400 })
  }
  const label = body.label.trim()
  const startDate = new Date(startValue)
  const endDate = new Date(endValue)
  try {
    const year = await prisma.$transaction(async (tx) => {
      const count = await tx.academicYear.count({ where: { schoolId: guarded.context.schoolId } })
      return tx.academicYear.create({
        data: {
          schoolId: guarded.context.schoolId,
          label,
          startDate,
          endDate,
          status: count === 0 ? 'ACTIVE' : 'ARCHIVED',
        },
      })
    })
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'ACADEMIC_YEAR_CREATED', target: year.id.toString() })
    return NextResponse.json({ ...year, id: year.id.toString(), schoolId: undefined }, { status: 201 })
  } catch (error) {
    return schoolApiError(error, 'school/years POST')
  }
}
