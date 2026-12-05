import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'

interface RouteContext { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const { id } = await params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const invite = await prisma.schoolInvite.findFirst({
    where: { id: BigInt(id), schoolId: guarded.context.schoolId },
    include: { section: { select: { grade: true, label: true } } },
  })
  if (!invite) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const status = invite.revokedAt
    ? 'REVOKED'
    : invite.expiresAt <= new Date()
      ? 'EXPIRED'
      : invite.maxUses !== null && invite.useCount >= invite.maxUses
        ? 'USED_UP'
        : 'ACTIVE'
  return NextResponse.json({
    id: invite.id.toString(),
    role: invite.role,
    label: invite.label,
    section: invite.section ? `${invite.section.grade}-${invite.section.label}` : null,
    expiresAt: invite.expiresAt,
    maxUses: invite.maxUses,
    useCount: invite.useCount,
    status,
  })
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const { id } = await params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const invite = await prisma.schoolInvite.findFirst({
      where: { id: BigInt(id), schoolId: guarded.context.schoolId },
      select: { id: true, revokedAt: true },
    })
    if (!invite) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    if (!invite.revokedAt) {
      const revoked = await prisma.schoolInvite.updateMany({
        where: { id: invite.id, schoolId: guarded.context.schoolId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      if (revoked.count !== 1) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'INVITE_REVOKED', target: id })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return schoolApiError(error, 'school/invites DELETE')
  }
}
