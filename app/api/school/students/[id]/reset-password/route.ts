import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'
import { generateSchoolTemporaryPassword, hashSchoolPassword } from '@/lib/school-password'
import { revokeSessions } from '@/lib/session-revocation'

interface RouteContext { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const student = await prisma.user.findFirst({
      where: { id, schoolId: guarded.context.schoolId, role: 'STUDENT' },
      select: { id: true },
    })
    if (!student) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const password = generateSchoolTemporaryPassword()
    const passwordHash = await hashSchoolPassword(password)
    const updated = await prisma.user.updateMany({
      where: { id: student.id, schoolId: guarded.context.schoolId, role: 'STUDENT' },
      data: { password: passwordHash, mustChangePassword: true },
    })
    if (updated.count !== 1) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    await revokeSessions('user', student.id, {
      actor: { type: 'SCHOOL_ADMIN', id: guarded.context.adminId.toString() },
      reason: 'TEMP_PASSWORD_RESET',
    })
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'STUDENT_PASSWORD_RESET', target: id })
    return NextResponse.json({ temporaryPassword: password })
  } catch (error) {
    return schoolApiError(error, 'school/students reset-password POST')
  }
}
