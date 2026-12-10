import { NextResponse } from 'next/server'
import { clearSchoolSession, getSchoolSession } from '@/lib/school-auth'
import { checkSessionRevokeRateLimit } from '@/lib/rate-limit'
import { revokeSessions } from '@/lib/session-revocation'

export async function POST() {
  const session = await getSchoolSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const limit = await checkSessionRevokeRateLimit(`school_admin:${session.sub}`)
  if (!limit.allowed) return NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 })

  const result = await revokeSessions('school_admin', session.sub, {
    actor: { type: 'SCHOOL_ADMIN', id: session.sub },
    reason: 'USER_SIGNOUT_EVERYWHERE',
  })
  await clearSchoolSession()
  return NextResponse.json({ ...result, signedOut: true }, { status: result.ok ? 200 : 503 })
}
