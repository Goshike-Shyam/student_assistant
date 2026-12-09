import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/prismaClient'
import { DEFAULT_TRIAL_DAYS, DEFAULT_TRIAL_SEAT_CAP, SETUP_LINK_DAYS } from '@/lib/school-config'
import { generateSchoolCode } from '@/lib/school-code'
import { logSchoolAudit } from '@/lib/school-audit'
import { getEffectiveSchoolStatus } from '@/lib/school-status'
import { parsePositiveId, requirePlatformAdmin } from '@/lib/admin-school-api'

const VALID_BOARDS = new Set(['CBSE', 'ICSE', 'STATE_BOARD', 'COMMON_CORE', 'OTHER'])

function isUniqueCodeConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'P2002') return false
  const target = 'meta' in error && error.meta && typeof error.meta === 'object' && 'target' in error.meta
    ? error.meta.target
    : null
  return Array.isArray(target) ? target.includes('school_code') : String(target).includes('school_code')
}

export async function GET(request: NextRequest) {
  const access = await requirePlatformAdmin()
  if (access.response) return access.response

  const search = request.nextUrl.searchParams.get('search')?.trim() ?? ''
  const status = request.nextUrl.searchParams.get('status') ?? ''
  const where: {
    status?: string
    OR?: Array<{ name?: { contains: string; mode: 'insensitive' }; schoolCode?: { contains: string; mode: 'insensitive' } }>
  } = {}
  if (['TRIAL', 'ACTIVE', 'EXPIRED', 'SUSPENDED'].includes(status)) where.status = status
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { schoolCode: { contains: search, mode: 'insensitive' } },
    ]
  }

  try {
    const schools = await prisma.school.findMany({
      where,
      include: { licence: true },
      orderBy: { createdAt: 'desc' },
    })
    const ids = schools.map((school) => school.id)
    const studentCounts = ids.length
      ? await prisma.user.groupBy({
          by: ['schoolId'],
          where: { schoolId: { in: ids }, role: 'STUDENT' },
          _count: { _all: true },
        })
      : []
    const teacherCounts = ids.length
      ? await prisma.teacher.groupBy({
          by: ['schoolId'],
          where: { schoolId: { in: ids } },
          _count: { _all: true },
        })
      : []
    const studentCountBySchool = new Map(
      studentCounts.map((entry) => [entry.schoolId?.toString() ?? '', entry._count._all]),
    )
    const teacherCountBySchool = new Map(
      teacherCounts.map((entry) => [entry.schoolId?.toString() ?? '', entry._count._all]),
    )

    return NextResponse.json({
      schools: schools.map((school) => ({
        ...school,
        id: school.id.toString(),
        licence: school.licence
          ? {
              ...school.licence,
              id: school.licence.id.toString(),
              schoolId: school.licence.schoolId.toString(),
            }
          : null,
        seatsUsed: studentCountBySchool.get(school.id.toString()) ?? 0,
        teachersCount: teacherCountBySchool.get(school.id.toString()) ?? 0,
        effectiveStatus: getEffectiveSchoolStatus(school.status, school.licence),
      })),
    })
  } catch (error) {
    console.error('[GET /api/admin/schools] Failed:', error)
    return NextResponse.json({ error: 'Failed to load schools' }, { status: 500 })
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

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const city = typeof body.city === 'string' ? body.city.trim() : null
  const invalidCity = body.city !== undefined && body.city !== null && typeof body.city !== 'string'
  const adminName = typeof body.adminName === 'string' ? body.adminName.trim() : ''
  const adminEmail = typeof body.adminEmail === 'string' ? body.adminEmail.trim().toLowerCase() : ''
  const boards = Array.isArray(body.boards)
    ? body.boards.filter((board): board is string => typeof board === 'string' && VALID_BOARDS.has(board))
    : []
  const invalidBoards = Array.isArray(body.boards) && body.boards.some(
    (board) => typeof board !== 'string' || !VALID_BOARDS.has(board),
  )
  const plan = body.plan === 'LICENCE' ? 'LICENCE' : body.plan === 'TRIAL' ? 'TRIAL' : null
  const maxStudents = body.maxStudents === undefined ? DEFAULT_TRIAL_SEAT_CAP : Number(body.maxStudents)
  const startsAt = typeof body.startsAt === 'string' ? new Date(body.startsAt) : new Date()
  const endsAt = typeof body.endsAt === 'string' && body.endsAt ? new Date(body.endsAt) : null
  const enteredTrialEnd = typeof body.trialEndsAt === 'string' && body.trialEndsAt
    ? new Date(body.trialEndsAt)
    : null
  const trialEndsAt = plan === 'TRIAL'
    ? enteredTrialEnd ?? new Date(startsAt.getTime() + DEFAULT_TRIAL_DAYS * 86400000)
    : null
  const invoiceRef = typeof body.invoiceRef === 'string' ? body.invoiceRef.trim() || null : null
  const leadId = body.leadId === undefined
    ? null
    : typeof body.leadId === 'string'
      ? parsePositiveId(body.leadId)
      : null

  if (
    !name ||
    name.length > 150 ||
    (city !== null && city.length > 100) ||
    invalidCity ||
    !adminName ||
    adminName.length > 100 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail) ||
    adminEmail.length > 255 ||
    !plan ||
    invalidBoards ||
    !Number.isInteger(maxStudents) ||
    maxStudents < 1 ||
    !Number.isFinite(startsAt.getTime()) ||
    (endsAt !== null && !Number.isFinite(endsAt.getTime())) ||
    (enteredTrialEnd !== null && !Number.isFinite(enteredTrialEnd.getTime())) ||
    (invoiceRef !== null && invoiceRef.length > 100) ||
    (body.leadId !== undefined && !leadId)
  ) {
    return NextResponse.json({ error: 'Please check the school, licence, and admin fields.' }, { status: 400 })
  }

  const rawToken = crypto.randomBytes(32).toString('base64url')
  const inviteTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')
  const inviteExpiresAt = new Date(Date.now() + SETUP_LINK_DAYS * 86400000)

  for (let attempt = 0; attempt < 5; attempt += 1) {
    let schoolCode: string
    try {
      schoolCode = await generateSchoolCode()
    } catch (error) {
      console.error('[POST /api/admin/schools] Could not generate school code:', error)
      return NextResponse.json({ error: 'Could not generate a school code. Please retry.' }, { status: 503 })
    }
    try {
      const school = await prisma.$transaction(async (transaction) => {
        if (leadId) {
          const lead = await transaction.schoolLead.findUnique({ where: { id: leadId }, select: { id: true } })
          if (!lead) throw new Error('SCHOOL_LEAD_NOT_FOUND')
        }
        const createdSchool = await transaction.school.create({
          data: {
            name,
            schoolCode,
            boards: Array.from(new Set(boards)).join(','),
            city,
            status: plan === 'TRIAL' ? 'TRIAL' : 'ACTIVE',
            createdVia: 'SALES',
          },
        })
        await transaction.schoolLicence.create({
          data: {
            schoolId: createdSchool.id,
            plan,
            maxStudents: Number.isInteger(maxStudents) ? maxStudents : DEFAULT_TRIAL_SEAT_CAP,
            startsAt,
            endsAt,
            trialEndsAt,
            invoiceRef,
          },
        })
        await transaction.schoolAdmin.create({
          data: {
            schoolId: createdSchool.id,
            name: adminName,
            email: adminEmail,
            inviteTokenHash,
            inviteExpiresAt,
          },
        })
        if (leadId) {
          await transaction.schoolLead.update({
            where: { id: leadId },
            data: { status: 'WON', schoolId: createdSchool.id },
          })
        }
        return createdSchool
      })

      logSchoolAudit({
        actorType: 'PLATFORM_ADMIN',
        actorId: access.session.adminId,
        action: 'SCHOOL_CREATED',
        schoolId: school.id,
        target: school.name,
        meta: { schoolCode, plan, adminEmail, leadId: leadId?.toString() ?? null },
      })
      return NextResponse.json({
        school: { id: school.id.toString(), name: school.name, schoolCode },
        setupLink: `/school/setup/${rawToken}`,
        setupLinkExpiresAt: inviteExpiresAt.toISOString(),
      }, { status: 201 })
    } catch (error) {
      if (error instanceof Error && error.message === 'SCHOOL_LEAD_NOT_FOUND') {
        return NextResponse.json({ error: 'School lead not found' }, { status: 404 })
      }
      if (isUniqueCodeConflict(error) && attempt < 4) continue
      if (isUniqueCodeConflict(error)) {
        return NextResponse.json({ error: 'Could not reserve a unique school code. Please retry.' }, { status: 409 })
      }
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        return NextResponse.json({ error: 'A school admin with this email already exists.' }, { status: 409 })
      }
      console.error('[POST /api/admin/schools] Failed:', error)
      return NextResponse.json({ error: 'Failed to create school' }, { status: 500 })
    }
  }

  return NextResponse.json({ error: 'Failed to create school' }, { status: 500 })
}
