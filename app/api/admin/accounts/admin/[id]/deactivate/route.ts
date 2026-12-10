import { NextResponse } from 'next/server'
import { getAdminSession } from '@/lib/admin-auth'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { revokeSessions } from '@/lib/session-revocation'

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(_request: Request, context: RouteContext) {
  const actor = await getAdminSession()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (actor.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { id } = await context.params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const adminId = BigInt(id)
  if (adminId.toString() === actor.adminId) {
    return NextResponse.json({ error: 'You cannot deactivate your own account.' }, { status: 409 })
  }

  const target = await prisma.admin.findUnique({
    where: { id: adminId },
    select: { id: true, role: true, isActive: true, name: true },
  })
  if (!target || target.role === 'SUPER_ADMIN') return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (!target.isActive) return NextResponse.json({ ok: true, alreadyInactive: true })

  const deactivated = await prisma.admin.updateMany({
    where: { id: target.id, isActive: true },
    data: { isActive: false },
  })
  if (deactivated.count !== 1) return NextResponse.json({ error: 'Account status changed. Refresh and retry.' }, { status: 409 })

  await revokeSessions('admin', target.id.toString(), {
    actor: { type: 'PLATFORM_ADMIN', id: actor.adminId },
    reason: 'ADMIN_DEACTIVATED',
  })
  logSchoolAudit({
    actorType: 'PLATFORM_ADMIN',
    actorId: actor.adminId,
    action: 'ADMIN_DEACTIVATED',
    target: target.name,
    meta: { adminId: target.id.toString() },
  })
  return NextResponse.json({ ok: true })
}
