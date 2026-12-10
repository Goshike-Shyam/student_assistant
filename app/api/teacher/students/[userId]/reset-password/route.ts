import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { getTeacherSession } from '@/lib/teacher-auth'
import { generateSchoolTemporaryPassword, hashSchoolPassword } from '@/lib/school-password'
import { revokeSessions } from '@/lib/session-revocation'

interface RouteContext {
  params: Promise<{ userId: string }>
}

export async function POST(_request: NextRequest, { params }: RouteContext) {
  const session = await getTeacherSession()
  if (!session || !/^\d+$/.test(session.teacherId)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const { userId } = await params
  if (!/^[0-9a-f-]{36}$/i.test(userId)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  try {
    const teacherId = BigInt(session.teacherId)
    const teacher = await prisma.teacher.findFirst({
      where: { id: teacherId, schoolStatus: 'APPROVED' },
      select: { id: true, schoolId: true },
    })
    if (!teacher?.schoolId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const eligibleStudent = await prisma.user.findFirst({
      where: {
        id: userId,
        role: 'STUDENT',
        schoolId: teacher.schoolId,
        classEnrollments: { some: { class: { teacherId } } },
      },
      select: { id: true },
    })
    if (!eligibleStudent) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const temporaryPassword = generateSchoolTemporaryPassword()
    const passwordHash = await hashSchoolPassword(temporaryPassword)
    const updated = await prisma.$transaction(async (tx) => {
      const student = await tx.user.findFirst({
        where: {
          id: eligibleStudent.id,
          role: 'STUDENT',
          schoolId: teacher.schoolId,
          classEnrollments: { some: { class: { teacherId } } },
        },
        select: { id: true },
      })
      if (!student) return false

      const result = await tx.user.updateMany({
        where: { id: student.id, schoolId: teacher.schoolId, role: 'STUDENT' },
        data: { password: passwordHash, mustChangePassword: true },
      })
      if (result.count !== 1) return false

      await tx.schoolAuditLog.create({
        data: {
          actorType: 'TEACHER',
          actorId: teacher.id.toString(),
          schoolId: teacher.schoolId,
          action: 'STUDENT_PASSWORD_RESET',
          target: student.id,
        },
      })
      return true
    })
    if (!updated) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    await revokeSessions('user', userId, {
      actor: { type: 'SYSTEM', id: session.teacherId },
      reason: 'TEMP_PASSWORD_RESET',
    })
    return NextResponse.json({ temporaryPassword })
  } catch (error) {
    console.error('[teacher/students/reset-password POST] Failed:', error)
    return NextResponse.json({ error: 'Unable to reset student password' }, { status: 500 })
  }
}
