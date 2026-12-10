import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { assertNoRollover, requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'
import { assignTeacher } from '@/lib/school-sync'

interface RouteContext { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const { id } = await params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const schoolClass = await prisma.schoolClass.findFirst({
    where: { id: BigInt(id), schoolId: guarded.context.schoolId },
    include: {
      section: { select: { grade: true, label: true, board: true } },
      teacher: { select: { id: true, name: true, email: true } },
      teacherClass: { include: { _count: { select: { enrollments: true } } } },
    },
  })
  if (!schoolClass) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({
    id: schoolClass.id.toString(),
    subjectId: schoolClass.subjectId,
    section: `${schoolClass.section.grade}-${schoolClass.section.label}`,
    teacher: schoolClass.teacher ? { ...schoolClass.teacher, id: schoolClass.teacher.id.toString() } : null,
    studentCount: schoolClass.teacherClass?._count.enrollments ?? 0,
  })
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const rolloverResponse = await assertNoRollover(guarded.context.schoolId)
  if (rolloverResponse) return rolloverResponse
  const { id } = await params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  let body: Record<string, unknown>
  try {
    const value: unknown = await request.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid')
    body = value as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (typeof body.teacherId !== 'string' || !/^\d+$/.test(body.teacherId)) {
    return NextResponse.json({ error: 'A teacher is required' }, { status: 400 })
  }
  const schoolClass = await prisma.schoolClass.findFirst({
    where: { id: BigInt(id), schoolId: guarded.context.schoolId },
    select: { id: true },
  })
  if (!schoolClass) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    await assignTeacher(guarded.context.schoolId, schoolClass.id, BigInt(body.teacherId))
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'CLASS_TEACHER_ASSIGNED', target: id, meta: { teacherId: body.teacherId } })
    return NextResponse.json({ ok: true })
  } catch (error) {
    if (error instanceof Error && error.message === 'Teacher must be approved') {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return schoolApiError(error, 'school/classes PATCH')
  }
}
