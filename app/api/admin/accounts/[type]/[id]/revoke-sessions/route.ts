import { NextRequest, NextResponse } from 'next/server'
import { getAdminSession } from '@/lib/admin-auth'
import { prisma } from '@/lib/prismaClient'
import { revokeSessions, type SessionAccountType } from '@/lib/session-revocation'

type RouteContext = { params: Promise<{ type: string; id: string }> }
const ACCOUNT_TYPES = new Set<SessionAccountType>(['user', 'teacher', 'admin', 'school_admin'])

function isSessionAccountType(value: string): value is SessionAccountType {
  return ACCOUNT_TYPES.has(value as SessionAccountType)
}

export async function POST(request: NextRequest, context: RouteContext) {
  const session = await getAdminSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { type, id } = await context.params
  if (!isSessionAccountType(type)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  if (type !== 'user' && !/^\d+$/.test(id)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'A reason is required.' }, { status: 400 })
  }
  const reason = body && typeof body === 'object' && !Array.isArray(body)
    ? (body as { reason?: unknown }).reason
    : undefined
  if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 200) {
    return NextResponse.json({ error: 'Provide a reason of 1 to 200 characters.' }, { status: 400 })
  }

  let exists = false
  switch (type) {
    case 'user':
      exists = Boolean(await prisma.user.findUnique({ where: { id }, select: { id: true } }))
      break
    case 'teacher':
      exists = Boolean(await prisma.teacher.findUnique({ where: { id: BigInt(id) }, select: { id: true } }))
      break
    case 'admin':
      exists = Boolean(await prisma.admin.findUnique({ where: { id: BigInt(id) }, select: { id: true } }))
      break
    case 'school_admin':
      exists = Boolean(await prisma.schoolAdmin.findUnique({ where: { id: BigInt(id) }, select: { id: true } }))
      break
  }
  if (!exists) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const result = await revokeSessions(type, id, {
    actor: { type: 'PLATFORM_ADMIN', id: session.adminId },
    reason: reason.trim(),
  })
  return NextResponse.json(result, { status: result.ok ? 200 : 503 })
}
