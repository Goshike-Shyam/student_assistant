import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { assertNoRollover, requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'
import { createNotification } from '@/lib/notifications'
import { renderSchoolEmail } from '@/lib/emails/templates'
import { sendSchoolEmail } from '@/lib/emails/send'

interface RouteContext { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, { params }: RouteContext) {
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
  if (body.decision !== 'approve' && body.decision !== 'reject') {
    return NextResponse.json({ error: 'Decision must be approve or reject' }, { status: 400 })
  }
  try {
    const result = await prisma.$transaction(async (tx) => {
      const teacher = await tx.teacher.findFirst({
        where: { id: BigInt(id), schoolId: guarded.context.schoolId, schoolStatus: 'PENDING' },
        select: { id: true },
      })
      if (!teacher) return false
      const requestRow = await tx.joinRequest.findFirst({
        where: { teacherId: teacher.id, schoolId: guarded.context.schoolId, status: 'PENDING' },
        select: { id: true },
      })
      if (!requestRow) return false
      const status = body.decision === 'approve' ? 'APPROVED' : 'REJECTED'
      const updatedRequest = await tx.joinRequest.updateMany({
        where: {
          id: requestRow.id,
          schoolId: guarded.context.schoolId,
          teacherId: teacher.id,
          status: 'PENDING',
        },
        data: { status, decidedBy: guarded.context.adminId, decidedAt: new Date() },
      })
      if (updatedRequest.count !== 1) return false
      const updatedTeacher = await tx.teacher.updateMany({
        where: { id: teacher.id, schoolId: guarded.context.schoolId, schoolStatus: 'PENDING' },
        data: { schoolStatus: status },
      })
      if (updatedTeacher.count !== 1) throw new Error('Teacher join request changed during decision')
      return true
    })
    if (!result) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    logSchoolAudit({
      actorType: 'SCHOOL_ADMIN',
      actorId: guarded.context.adminId.toString(),
      schoolId: guarded.context.schoolId,
      action: body.decision === 'approve' ? 'TEACHER_APPROVED' : 'TEACHER_REJECTED',
      target: id,
    })
    const [teacher, school] = await Promise.all([
      prisma.teacher.findUnique({ where: { id: BigInt(id) }, select: { id: true, name: true, email: true } }),
      prisma.school.findUnique({ where: { id: guarded.context.schoolId }, select: { name: true } }),
    ])
    if (teacher && school) {
      const approved = body.decision === 'approve'
      await createNotification({
        userId: teacher.id.toString(),
        userRole: 'TEACHER',
        title: `School request ${approved ? 'approved' : 'rejected'}`,
        body: approved
          ? `${school.name} approved your teacher request.`
          : `${school.name} rejected your teacher request.`,
        href: '/teacher/dashboard',
        category: 'system',
        priority: approved ? 'medium' : 'high',
      })
      const template = renderSchoolEmail({
        type: 'TEACHER_DECISION',
        schoolName: school.name,
        message: approved
          ? `Your request to join ${school.name} as a teacher was approved.`
          : `Your request to join ${school.name} as a teacher was rejected.`,
      })
      await sendSchoolEmail({
        type: 'TEACHER_DECISION',
        to: teacher.email,
        schoolId: guarded.context.schoolId,
        dedupeKey: `TEACHER_DECISION:${guarded.context.schoolId}:${teacher.id}:${body.decision}`,
        ...template,
      })
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    return schoolApiError(error, 'school/teachers decision POST')
  }
}
