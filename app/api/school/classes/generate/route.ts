import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { assertNoRollover, requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'
import { generateClasses } from '@/lib/school-sync'

export async function POST(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const rolloverResponse = await assertNoRollover(guarded.context.schoolId)
  if (rolloverResponse) return rolloverResponse
  let body: Record<string, unknown>
  try {
    const value: unknown = await request.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid')
    body = value as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (body.sectionId !== undefined && (typeof body.sectionId !== 'string' || !/^\d+$/.test(body.sectionId))) {
    return NextResponse.json({ error: 'Invalid section id' }, { status: 400 })
  }
  try {
    const year = await prisma.academicYear.findFirst({
      where: { schoolId: guarded.context.schoolId, status: 'ACTIVE' },
      select: { id: true },
    })
    if (!year) return NextResponse.json({ error: 'Create an active academic year first' }, { status: 409 })
    const created = await generateClasses(
      guarded.context.schoolId,
      year.id,
      typeof body.sectionId === 'string' ? BigInt(body.sectionId) : undefined,
    )
    logSchoolAudit({
      actorType: 'SCHOOL_ADMIN',
      actorId: guarded.context.adminId.toString(),
      schoolId: guarded.context.schoolId,
      action: 'CLASSES_GENERATED',
      target: body.sectionId ? String(body.sectionId) : 'all',
      meta: { created },
    })
    return NextResponse.json({ created })
  } catch (error) {
    return schoolApiError(error, 'school/classes/generate POST')
  }
}
