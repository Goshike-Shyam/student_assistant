import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { parseOptionalDate, parsePositiveId, requirePlatformAdmin } from '@/lib/admin-school-api'

const USER_TYPES = new Set(['student', 'teacher', 'parent'])
const MODES = new Set(['ALLOW', 'DENY'])

export async function GET() {
  const access = await requirePlatformAdmin()
  if (access.response) return access.response

  try {
    const overrides = await prisma.entitlementOverride.findMany({
      where: {
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { createdAt: 'desc' },
    })
    return NextResponse.json({
      overrides: overrides.map((override) => ({ ...override, id: override.id.toString() })),
    })
  } catch (error) {
    console.error('[GET /api/admin/entitlement-overrides] Failed:', error)
    return NextResponse.json({ error: 'Failed to load overrides' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const access = await requirePlatformAdmin()
  if (access.response) return access.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const userType = typeof body.userType === 'string' ? body.userType : ''
  const userId = typeof body.userId === 'string' ? body.userId.trim() : ''
  const mode = typeof body.mode === 'string' ? body.mode : ''
  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  const expiresAt = parseOptionalDate(body.expiresAt)
  if (
    !USER_TYPES.has(userType) ||
    !userId ||
    userId.length > 40 ||
    !MODES.has(mode) ||
    !reason ||
    reason.length > 300 ||
    (body.expiresAt !== undefined && expiresAt === undefined) ||
    (expiresAt instanceof Date && expiresAt.getTime() <= Date.now()) ||
    (userType === 'teacher' && !parsePositiveId(userId))
  ) {
    return NextResponse.json({ error: 'Please provide valid override details.' }, { status: 400 })
  }

  try {
    let targetExists = false
    if (userType === 'teacher') {
      const teacherId = parsePositiveId(userId)
      targetExists = Boolean(teacherId && await prisma.teacher.findUnique({ where: { id: teacherId }, select: { id: true } }))
    } else {
      targetExists = Boolean(await prisma.user.findFirst({
        where: { id: userId, role: userType === 'student' ? 'STUDENT' : 'PARENT' },
        select: { id: true },
      }))
    }
    if (!targetExists) return NextResponse.json({ error: 'User not found' }, { status: 404 })

    const override = await prisma.entitlementOverride.create({
      data: {
        userType,
        userId,
        mode,
        reason,
        expiresAt: expiresAt ?? null,
        setBy: access.session.adminId,
      },
    })
    logSchoolAudit({
      actorType: 'PLATFORM_ADMIN',
      actorId: access.session.adminId,
      action: 'ENTITLEMENT_OVERRIDE_SET',
      target: `${userType}:${userId}`,
      meta: { mode, reason, expiresAt: expiresAt?.toISOString() ?? null },
    })
    return NextResponse.json({ override: { ...override, id: override.id.toString() } }, { status: 201 })
  } catch (error) {
    console.error('[POST /api/admin/entitlement-overrides] Failed:', error)
    return NextResponse.json({ error: 'Failed to create override' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const access = await requirePlatformAdmin()
  if (access.response) return access.response

  const id = parsePositiveId(request.nextUrl.searchParams.get('id') ?? '')
  if (!id) return NextResponse.json({ error: 'A valid override id is required' }, { status: 400 })
  try {
    const result = await prisma.entitlementOverride.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    if (result.count !== 1) return NextResponse.json({ error: 'Active override not found' }, { status: 404 })
    logSchoolAudit({
      actorType: 'PLATFORM_ADMIN',
      actorId: access.session.adminId,
      action: 'ENTITLEMENT_OVERRIDE_REVOKED',
      target: id.toString(),
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[DELETE /api/admin/entitlement-overrides] Failed:', error)
    return NextResponse.json({ error: 'Failed to revoke override' }, { status: 500 })
  }
}
