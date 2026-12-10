import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { assertNoRollover, requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'
import { revokeSessions } from '@/lib/session-revocation'

interface RouteContext { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const rolloverResponse = await assertNoRollover(guarded.context.schoolId)
  if (rolloverResponse) return rolloverResponse
  const { id } = await params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const teacher = await prisma.teacher.findFirst({
      where: { id: BigInt(id), schoolId: guarded.context.schoolId },
      select: { id: true },
    })
    if (!teacher) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const assignedClasses = await prisma.schoolClass.count({
      where: { schoolId: guarded.context.schoolId, teacherId: teacher.id },
    })
    if (assignedClasses > 0) return NextResponse.json({ error: 'Reassign their classes first' }, { status: 409 })
    const removed = await prisma.teacher.updateMany({
      where: { id: teacher.id, schoolId: guarded.context.schoolId },
      data: { schoolId: null, schoolStatus: null },
    })
    if (removed.count !== 1) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    await revokeSessions('teacher', teacher.id.toString(), {
      actor: { type: 'SCHOOL_ADMIN', id: guarded.context.adminId.toString() },
      reason: 'SCHOOL_TEACHER_REMOVED',
    })
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'TEACHER_REMOVED', target: id })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return schoolApiError(error, 'school/teachers remove POST')
  }
}
