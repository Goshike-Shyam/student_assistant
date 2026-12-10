import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/prismaClient'
import { SETUP_LINK_DAYS } from '@/lib/school-config'
import { logSchoolAudit } from '@/lib/school-audit'
import { parsePositiveId, requirePlatformAdmin } from '@/lib/admin-school-api'
import { getAppUrl } from '@/lib/app-url'
import { renderSchoolEmail } from '@/lib/emails/templates'
import { sendSchoolEmail } from '@/lib/emails/send'

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, context: RouteContext) {
  const access = await requirePlatformAdmin()
  if (access.response) return access.response
  const { id } = await context.params
  const schoolId = parsePositiveId(id)
  if (!schoolId) return NextResponse.json({ error: 'Invalid school id' }, { status: 400 })

  let adminId: bigint | undefined
  try {
    const body = await request.json()
    if (typeof body.adminId === 'string') {
      adminId = parsePositiveId(body.adminId) ?? undefined
      if (!adminId) return NextResponse.json({ error: 'Invalid school admin id' }, { status: 400 })
    }
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  try {
    const schoolAdmin = await prisma.schoolAdmin.findFirst({
      where: { schoolId, ...(adminId ? { id: adminId } : {}) },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, email: true, school: { select: { name: true, schoolCode: true } } },
    })
    if (!schoolAdmin) return NextResponse.json({ error: 'School admin not found' }, { status: 404 })

    const token = crypto.randomBytes(32).toString('base64url')
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
    const expiresAt = new Date(Date.now() + SETUP_LINK_DAYS * 86400000)
    await prisma.schoolAdmin.update({
      where: { id: schoolAdmin.id },
      data: {
        inviteTokenHash: tokenHash,
        inviteExpiresAt: expiresAt,
        passwordHash: null,
        passwordSetAt: null,
      },
    })
    logSchoolAudit({
      actorType: 'PLATFORM_ADMIN',
      actorId: access.session.adminId,
      action: 'SCHOOL_ADMIN_LINK_REGENERATED',
      schoolId,
      target: schoolAdmin.email,
      meta: { adminId: schoolAdmin.id.toString() },
    })
    const setupUrl = `${getAppUrl()}/school/setup/${token}`
    const template = renderSchoolEmail({
      type: 'SETUP_LINK',
      schoolName: schoolAdmin.school.name,
      message: `Use this one-time link to set up your school administrator account. It expires in ${SETUP_LINK_DAYS} days. Your school code is ${schoolAdmin.school.schoolCode}.`,
      url: setupUrl,
      linkText: 'Set up your school administrator account',
    })
    await sendSchoolEmail({
      type: 'SETUP_LINK',
      to: schoolAdmin.email,
      schoolId,
      dedupeKey: `SETUP_LINK:${schoolAdmin.id}:${tokenHash}`,
      ...template,
    })
    return NextResponse.json({
      setupLink: `/school/setup/${token}`,
      setupLinkExpiresAt: expiresAt.toISOString(),
    })
  } catch (error) {
    console.error('[POST /api/admin/schools/:id/admin-link] Failed:', error)
    return NextResponse.json({ error: 'Failed to generate setup link' }, { status: 500 })
  }
}
