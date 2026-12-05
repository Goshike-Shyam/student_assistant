import { randomInt } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'

interface RouteContext { params: Promise<{ id: string }> }
const PASSWORD_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'

function temporaryPassword(): string {
  return Array.from({ length: 8 }, () => PASSWORD_CHARS[randomInt(PASSWORD_CHARS.length)]).join('')
}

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
    const password = temporaryPassword()
    const passwordHash = await bcrypt.hash(password, 12)
    const updated = await prisma.user.updateMany({
      where: { id: student.id, schoolId: guarded.context.schoolId, role: 'STUDENT' },
      data: { password: passwordHash, mustChangePassword: true },
    })
    if (updated.count !== 1) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'STUDENT_PASSWORD_RESET', target: id })
    return NextResponse.json({ temporaryPassword: password })
  } catch (error) {
    return schoolApiError(error, 'school/students reset-password POST')
  }
}
