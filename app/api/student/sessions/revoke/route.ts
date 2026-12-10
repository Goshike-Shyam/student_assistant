import { NextResponse } from 'next/server'
import { clearStudentSession, getStudentSession } from '@/lib/student-session'
import { revokeSessions } from '@/lib/session-revocation'
import { checkSessionRevokeRateLimit } from '@/lib/rate-limit'

export async function POST() {
  const session = await getStudentSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const limit = await checkSessionRevokeRateLimit(`user:${session.userId}`)
  if (!limit.allowed) return NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 })

  const result = await revokeSessions('user', session.userId, {
    actor: { type: 'SELF', id: session.userId },
    reason: 'USER_SIGNOUT_EVERYWHERE',
  })
  await clearStudentSession()
  return NextResponse.json({ ...result, signedOut: true }, { status: result.ok ? 200 : 503 })
}
