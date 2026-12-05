import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { DEFAULT_TRIAL_SEAT_CAP } from '@/lib/school-config'
import { getEffectiveSchoolStatus } from '@/lib/school-status'
import { parseOptionalDate, parsePositiveId, requirePlatformAdmin } from '@/lib/admin-school-api'

type RouteContext = { params: Promise<{ id: string }> }
const VALID_STATUS = new Set(['TRIAL', 'ACTIVE', 'EXPIRED', 'SUSPENDED'])
const VALID_PLAN = new Set(['TRIAL', 'LICENCE'])

export async function GET(_request: NextRequest, context: RouteContext) {
  const access = await requirePlatformAdmin()
  if (access.response) return access.response
  const { id } = await context.params
  const schoolId = parsePositiveId(id)
  if (!schoolId) return NextResponse.json({ error: 'Invalid school id' }, { status: 400 })

  try {
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      include: {
        licence: true,
        admins: { select: { id: true, name: true, email: true, passwordSetAt: true, createdAt: true } },
      },
    })
    if (!school) return NextResponse.json({ error: 'School not found' }, { status: 404 })

    const studentsCount = await prisma.user.count({
      where: { schoolId, role: 'STUDENT' },
    })
    const teachersCount = await prisma.teacher.count({ where: { schoolId } })
    const auditEntries = await prisma.schoolAuditLog.findMany({
      where: { schoolId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    })
    return NextResponse.json({
      school: {
        ...school,
        id: school.id.toString(),
        licence: school.licence
          ? {
              ...school.licence,
              id: school.licence.id.toString(),
              schoolId: school.licence.schoolId.toString(),
            }
          : null,
        admins: school.admins.map((admin) => ({ ...admin, id: admin.id.toString() })),
        effectiveStatus: getEffectiveSchoolStatus(school.status, school.licence),
      },
      counts: { students: studentsCount, teachers: teachersCount },
      auditEntries: auditEntries.map((entry) => ({
        ...entry,
        id: entry.id.toString(),
        schoolId: entry.schoolId?.toString() ?? null,
      })),
    })
  } catch (error) {
    console.error('[GET /api/admin/schools/:id] Failed:', error)
    return NextResponse.json({ error: 'Failed to load school' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const access = await requirePlatformAdmin()
  if (access.response) return access.response
  const { id } = await context.params
  const schoolId = parsePositiveId(id)
  if (!schoolId) return NextResponse.json({ error: 'Invalid school id' }, { status: 400 })

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const schoolData: { name?: string; boards?: string; city?: string | null; status?: string } = {}
  if (typeof body.name === 'string') schoolData.name = body.name.trim()
  if (typeof body.boards === 'string') schoolData.boards = body.boards
  if (typeof body.city === 'string' || body.city === null) schoolData.city = body.city
  if (typeof body.status === 'string') schoolData.status = body.status
  if (
    (schoolData.name !== undefined && (!schoolData.name || schoolData.name.length > 150)) ||
    (schoolData.status !== undefined && !VALID_STATUS.has(schoolData.status)) ||
    (schoolData.boards !== undefined && schoolData.boards.length > 500) ||
    (schoolData.city !== undefined && schoolData.city !== null && schoolData.city.length > 100)
  ) {
    return NextResponse.json({ error: 'Invalid school profile fields' }, { status: 400 })
  }

  const licenceInput = body.licence
  let licenceData:
    | {
        plan?: string
        maxStudents?: number
        startsAt?: Date
        endsAt?: Date | null
        trialEndsAt?: Date | null
        invoiceRef?: string | null
      }
    | undefined
  if (licenceInput !== undefined) {
    if (!licenceInput || typeof licenceInput !== 'object' || Array.isArray(licenceInput)) {
      return NextResponse.json({ error: 'Invalid licence fields' }, { status: 400 })
    }
    const value = licenceInput as Record<string, unknown>
    const startsAt = parseOptionalDate(value.startsAt)
    const endsAt = parseOptionalDate(value.endsAt)
    const trialEndsAt = parseOptionalDate(value.trialEndsAt)
    if (
      (value.plan !== undefined && (typeof value.plan !== 'string' || !VALID_PLAN.has(value.plan))) ||
      (value.maxStudents !== undefined && (!Number.isInteger(value.maxStudents) || Number(value.maxStudents) < 1)) ||
      (value.startsAt !== undefined && !startsAt) ||
      (value.endsAt !== undefined && endsAt === undefined) ||
      (value.trialEndsAt !== undefined && trialEndsAt === undefined) ||
      (value.invoiceRef !== undefined && value.invoiceRef !== null &&
        (typeof value.invoiceRef !== 'string' || value.invoiceRef.length > 100))
    ) {
      return NextResponse.json({ error: 'Invalid licence fields' }, { status: 400 })
    }
    licenceData = {
      plan: typeof value.plan === 'string' ? value.plan : undefined,
      maxStudents: typeof value.maxStudents === 'number' ? value.maxStudents : undefined,
      startsAt: startsAt instanceof Date ? startsAt : undefined,
      endsAt,
      trialEndsAt,
      invoiceRef: typeof value.invoiceRef === 'string' ? value.invoiceRef : value.invoiceRef === null ? null : undefined,
    }
  }

  try {
    const existing = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true, status: true },
    })
    if (!existing) return NextResponse.json({ error: 'School not found' }, { status: 404 })

    const updated = await prisma.$transaction(async (transaction) => {
      const school = await transaction.school.update({ where: { id: schoolId }, data: schoolData })
      if (licenceData) {
        await transaction.schoolLicence.upsert({
          where: { schoolId },
          create: {
            schoolId,
            plan: licenceData.plan ?? 'TRIAL',
            maxStudents: licenceData.maxStudents ?? DEFAULT_TRIAL_SEAT_CAP,
            startsAt: licenceData.startsAt ?? new Date(),
            endsAt: licenceData.endsAt ?? null,
            trialEndsAt: licenceData.trialEndsAt ?? null,
            invoiceRef: licenceData.invoiceRef ?? null,
          },
          update: licenceData,
        })
      }
      return school
    })
    logSchoolAudit({
      actorType: 'PLATFORM_ADMIN',
      actorId: access.session.adminId,
      action: 'SCHOOL_EDITED',
      schoolId,
      target: updated.name,
      meta: { fields: Object.keys(schoolData), licenceEdited: Boolean(licenceData) },
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[PATCH /api/admin/schools/:id] Failed:', error)
    return NextResponse.json({ error: 'Failed to update school' }, { status: 500 })
  }
}
