import { createHash, randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'

function inviteStatus(invite: {
  expiresAt: Date
  maxUses: number | null
  useCount: number
  revokedAt: Date | null
}, now: Date): string {
  if (invite.revokedAt) return 'REVOKED'
  if (invite.expiresAt <= now) return 'EXPIRED'
  if (invite.maxUses !== null && invite.useCount >= invite.maxUses) return 'USED_UP'
  return 'ACTIVE'
}

export async function GET(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const invites = await prisma.schoolInvite.findMany({
    where: { schoolId: guarded.context.schoolId },
    include: { section: { select: { grade: true, label: true } } },
    orderBy: { createdAt: 'desc' },
  })
  const now = new Date()
  return NextResponse.json(invites.map((invite) => ({
    id: invite.id.toString(),
    role: invite.role,
    label: invite.label,
    section: invite.section ? `${invite.section.grade}-${invite.section.label}` : null,
    expiresAt: invite.expiresAt,
    maxUses: invite.maxUses,
    useCount: invite.useCount,
    status: inviteStatus(invite, now),
    createdAt: invite.createdAt,
  })))
}

export async function POST(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  let body: Record<string, unknown>
  try {
    const value: unknown = await request.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid')
    body = value as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (body.role !== 'TEACHER' && body.role !== 'STUDENT') {
    return NextResponse.json({ error: 'Role must be TEACHER or STUDENT' }, { status: 400 })
  }
  if (typeof body.label !== 'string' || !body.label.trim() || body.label.trim().length > 100) {
    return NextResponse.json({ error: 'Label must be 1-100 characters' }, { status: 400 })
  }
  const expiresInDays = body.expiresInDays === undefined ? 14 : body.expiresInDays
  if (!Number.isInteger(expiresInDays) || (expiresInDays as number) < 1 || (expiresInDays as number) > 60) {
    return NextResponse.json({ error: 'Expiry must be between 1 and 60 days' }, { status: 400 })
  }
  if (body.maxUses !== undefined && body.maxUses !== null && (!Number.isInteger(body.maxUses) || (body.maxUses as number) < 1)) {
    return NextResponse.json({ error: 'Maximum uses must be a positive whole number' }, { status: 400 })
  }
  let sectionId: bigint | null = null
  if (body.sectionId !== undefined && body.sectionId !== null) {
    if (body.role !== 'STUDENT' || typeof body.sectionId !== 'string' || !/^\d+$/.test(body.sectionId)) {
      return NextResponse.json({ error: 'Only student invites may include a valid section' }, { status: 400 })
    }
    sectionId = BigInt(body.sectionId)
    const section = await prisma.schoolSection.findFirst({
      where: { id: sectionId, schoolId: guarded.context.schoolId },
      select: { id: true },
    })
    if (!section) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  try {
    const invite = await prisma.schoolInvite.create({
      data: {
        schoolId: guarded.context.schoolId,
        role: body.role,
        tokenHash,
        label: body.label.trim(),
        sectionId,
        expiresAt: new Date(Date.now() + (expiresInDays as number) * 24 * 60 * 60 * 1000),
        maxUses: typeof body.maxUses === 'number' ? body.maxUses : null,
        createdBy: guarded.context.adminId,
      },
      select: { id: true },
    })
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'INVITE_CREATED', target: invite.id.toString(), meta: { role: body.role } })
    return NextResponse.json({
      id: invite.id.toString(),
      link: new URL(`/join/${token}`, request.nextUrl.origin).toString(),
    }, { status: 201 })
  } catch (error) {
    return schoolApiError(error, 'school/invites POST')
  }
}
