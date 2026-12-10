import bcrypt from 'bcryptjs'
import { NextRequest, NextResponse } from 'next/server'
import { hashPassword } from '@/lib/admin-auth'
import { invalidateStudentCache } from '@/lib/cache/session-cache'
import { prisma } from '@/lib/prismaClient'
import { clearStudentSession, getStudentSession } from '@/lib/student-session'
import { revokeSessions } from '@/lib/session-revocation'

export async function POST(request: NextRequest) {
  const session = await getStudentSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const values = body as Record<string, unknown>
  const currentPassword = typeof values.currentPassword === 'string' ? values.currentPassword : ''
  const newPassword = typeof values.newPassword === 'string' ? values.newPassword : ''

  if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
    return NextResponse.json({ error: 'New password must be at least 8 characters and contain a letter and a number.' }, { status: 400 })
  }

  const user = await prisma.user.findFirst({
    where: { id: session.userId, role: 'STUDENT' },
    select: { id: true, password: true },
  })
  if (!user || !user.password.startsWith('$2') || !await bcrypt.compare(currentPassword, user.password)) {
    return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 400 })
  }

  const password = await hashPassword(newPassword)
  await prisma.user.update({
    where: { id: user.id },
    data: { password, mustChangePassword: false },
  })
  await invalidateStudentCache(user.id)
  await revokeSessions('user', user.id, {
    actor: { type: 'SELF', id: user.id },
    reason: 'PASSWORD_CHANGED',
  })
  await clearStudentSession()
  return NextResponse.json({ ok: true, signedOut: true })
}
