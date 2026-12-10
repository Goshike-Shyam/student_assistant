import { NextResponse } from 'next/server'
import { deleteTeacherSession, getTeacherSession } from '@/lib/teacher-auth'
import { checkSessionRevokeRateLimit } from '@/lib/rate-limit'
import { revokeSessions } from '@/lib/session-revocation'

export async function POST() {
  const session = await getTeacherSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const limit = await checkSessionRevokeRateLimit(`teacher:${session.teacherId}`)
  if (!limit.allowed) return NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 })

  const result = await revokeSessions('teacher', session.teacherId, {
    actor: { type: 'SELF', id: session.teacherId },
    reason: 'USER_SIGNOUT_EVERYWHERE',
  })
  await deleteTeacherSession()
  return NextResponse.json({ ...result, signedOut: true }, { status: result.ok ? 200 : 503 })
}
