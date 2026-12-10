import { NextResponse } from 'next/server'
import { deleteParentSession, getParentSession } from '@/lib/parent-auth'
import { checkSessionRevokeRateLimit } from '@/lib/rate-limit'
import { revokeSessions } from '@/lib/session-revocation'

export async function POST() {
  const session = await getParentSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const limit = await checkSessionRevokeRateLimit(`user:${session.parentId}`)
  if (!limit.allowed) return NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 })

  const result = await revokeSessions('user', session.parentId, {
    actor: { type: 'SELF', id: session.parentId },
    reason: 'USER_SIGNOUT_EVERYWHERE',
  })
  await deleteParentSession()
  return NextResponse.json({ ...result, signedOut: true }, { status: result.ok ? 200 : 503 })
}
