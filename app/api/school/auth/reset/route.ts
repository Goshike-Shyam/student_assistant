import { createHash } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { clearSchoolSession } from '@/lib/school-auth'
import { revokeSessions } from '@/lib/session-revocation'

const FAILURE = { error: 'This reset link is invalid or expired.' }

export async function POST(request: NextRequest) {
  let token = ''
  let password = ''
  try {
    const body: unknown = await request.json()
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      const value = body as { token?: unknown; password?: unknown }
      if (typeof value.token === 'string') token = value.token
      if (typeof value.password === 'string') password = value.password
    }
  } catch {
    return NextResponse.json(FAILURE, { status: 400 })
  }
  if (!token || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return NextResponse.json(FAILURE, { status: 400 })
  }

  const tokenHash = createHash('sha256').update(token).digest('hex')
  try {
    const passwordHash = await bcrypt.hash(password, 12)
    const admin = await prisma.$transaction(async (tx) => {
      const reset = await tx.schoolAdminReset.findFirst({
        where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
        select: { id: true, adminId: true },
      })
      if (!reset) return null
      const consumed = await tx.schoolAdminReset.updateMany({
        where: { id: reset.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      })
      if (consumed.count !== 1) return null
      const updated = await tx.schoolAdmin.update({
        where: { id: reset.adminId },
        data: { passwordHash, passwordSetAt: new Date() },
        select: { id: true, schoolId: true },
      })
      return updated
    })
    if (!admin) return NextResponse.json(FAILURE, { status: 400 })
    logSchoolAudit({
      actorType: 'SCHOOL_ADMIN',
      actorId: admin.id.toString(),
      schoolId: admin.schoolId,
      action: 'PASSWORD_RESET',
      target: 'school_admin',
    })
    await revokeSessions('school_admin', admin.id.toString(), {
      actor: { type: 'SCHOOL_ADMIN', id: admin.id.toString() },
      reason: 'PASSWORD_CHANGED',
    })
    await clearSchoolSession()
    return NextResponse.json({ ok: true, signedOut: true })
  } catch {
    console.error('[school/auth/reset] Reset could not be completed')
    return NextResponse.json(FAILURE, { status: 400 })
  }
}
