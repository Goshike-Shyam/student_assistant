import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'

export async function POST(request: NextRequest) {
  let body: { token?: unknown; password?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid setup link or password.' }, { status: 400 })
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid setup link or password.' }, { status: 400 })
  }

  const token = typeof body.token === 'string' ? body.token : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!token || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return NextResponse.json(
      { error: 'Password must be at least 8 characters and include a letter and a number.' },
      { status: 400 },
    )
  }

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
  let admin
  try {
    admin = await prisma.schoolAdmin.findFirst({
      where: { inviteTokenHash: tokenHash, inviteExpiresAt: { gt: new Date() } },
      select: { id: true, schoolId: true },
    })
  } catch (error) {
    console.error('[school/auth/setup] Could not verify setup link:', error)
    return NextResponse.json({ error: 'Could not verify setup link.' }, { status: 500 })
  }
  if (!admin) {
    return NextResponse.json({ error: 'This setup link is invalid or expired.' }, { status: 400 })
  }

  try {
    const passwordHash = await bcrypt.hash(password, 12)
    const updated = await prisma.schoolAdmin.updateMany({
      where: {
        id: admin.id,
        inviteTokenHash: tokenHash,
        inviteExpiresAt: { gt: new Date() },
      },
      data: {
        passwordHash,
        passwordSetAt: new Date(),
        inviteTokenHash: null,
        inviteExpiresAt: null,
      },
    })
    if (updated.count !== 1) {
      return NextResponse.json({ error: 'This setup link is invalid or expired.' }, { status: 400 })
    }

    logSchoolAudit({
      actorType: 'SCHOOL_ADMIN',
      actorId: admin.id.toString(),
      action: 'PASSWORD_SETUP',
      schoolId: admin.schoolId,
      target: 'school_admin',
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[school/auth/setup] Failed:', error)
    return NextResponse.json({ error: 'Could not set up the account.' }, { status: 500 })
  }
}
