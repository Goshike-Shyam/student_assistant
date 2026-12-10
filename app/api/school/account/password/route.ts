import bcrypt from 'bcryptjs'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { clearSchoolSession, getSchoolSession } from '@/lib/school-auth'
import { hashSchoolPassword } from '@/lib/school-password'
import { logSchoolAudit } from '@/lib/school-audit'
import { revokeSessions } from '@/lib/session-revocation'

export async function POST(request: NextRequest) {
  const session = await getSchoolSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }
  const values = body && typeof body === 'object' && !Array.isArray(body)
    ? body as { currentPassword?: unknown; newPassword?: unknown }
    : {}
  const currentPassword = typeof values.currentPassword === 'string' ? values.currentPassword : ''
  const newPassword = typeof values.newPassword === 'string' ? values.newPassword : ''
  if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
    return NextResponse.json(
      { error: 'Password must be at least 8 characters and include a letter and a number.' },
      { status: 400 },
    )
  }

  const admin = await prisma.schoolAdmin.findUnique({
    where: { id: BigInt(session.sub) },
    select: { id: true, schoolId: true, passwordHash: true },
  })
  if (!admin?.passwordHash || !await bcrypt.compare(currentPassword, admin.passwordHash)) {
    return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 400 })
  }

  const passwordHash = await hashSchoolPassword(newPassword)
  await prisma.schoolAdmin.update({
    where: { id: admin.id },
    data: { passwordHash, passwordSetAt: new Date() },
  })
  logSchoolAudit({
    actorType: 'SCHOOL_ADMIN',
    actorId: admin.id.toString(),
    schoolId: admin.schoolId,
    action: 'PASSWORD_CHANGED',
    target: 'school_admin',
  })
  await revokeSessions('school_admin', admin.id.toString(), {
    actor: { type: 'SCHOOL_ADMIN', id: admin.id.toString() },
    reason: 'PASSWORD_CHANGED',
  })
  await clearSchoolSession()
  return NextResponse.json({ ok: true, signedOut: true })
}
