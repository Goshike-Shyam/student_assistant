import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { assertNoRollover, requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'
import { createLinkRequest, hasPaidPlan } from '@/lib/school-link'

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
  if (typeof body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
    return NextResponse.json({ error: 'Enter a valid teacher email' }, { status: 400 })
  }
  const email = body.email.trim().toLowerCase()
  const teacher = await prisma.teacher.findUnique({
    where: { email },
    select: { id: true, schoolId: true, subscriptionStatus: true },
  })
  if (!teacher) return NextResponse.json({ error: 'Teacher not found' }, { status: 404 })
  if (teacher.schoolId !== null && teacher.schoolId !== guarded.context.schoolId) {
    return NextResponse.json({ error: 'Teacher belongs to another school' }, { status: 409 })
  }
  if (teacher.schoolId === null && (await hasPaidPlan('teacher', teacher.id.toString())).paid) {
    try {
      const request = await createLinkRequest({
        userType: 'teacher',
        userId: teacher.id.toString(),
        schoolId: guarded.context.schoolId,
        initiatedBy: 'SCHOOL_ADMIN',
        initialStatus: 'PENDING_PLATFORM',
      })
      return NextResponse.json({
        pending: true,
        message: 'This teacher has a personal plan; a platform administrator will decide.',
        requestId: request.id,
      }, { status: 202 })
    } catch (error) {
      return schoolApiError(error, 'school/teachers/link paid request')
    }
  }
  try {
    const linked = await prisma.teacher.updateMany({
      where: {
        id: teacher.id,
        OR: [{ schoolId: null }, { schoolId: guarded.context.schoolId }],
      },
      data: { schoolId: guarded.context.schoolId, schoolStatus: 'APPROVED' },
    })
    if (linked.count !== 1) return NextResponse.json({ error: 'Teacher belongs to another school' }, { status: 409 })
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'TEACHER_LINKED', target: teacher.id.toString() })
    return NextResponse.json({ ok: true, teacherId: teacher.id.toString() })
  } catch (error) {
    return schoolApiError(error, 'school/teachers/link POST')
  }
}
