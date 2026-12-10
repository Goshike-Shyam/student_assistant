import { NextRequest, NextResponse } from 'next/server'
import { getStudentSession } from '@/lib/student-session'
import { prisma } from '@/lib/prismaClient'
import { checkStudentSchoolLinkRateLimit } from '@/lib/rate-limit'
import { resolveJoinTarget } from '@/lib/school-join'
import { normaliseAdmissionNo } from '@/lib/school-student-id'
import { createLinkRequest } from '@/lib/school-link'
import { renderSchoolEmail } from '@/lib/emails/templates'
import { sendSchoolEmail } from '@/lib/emails/send'

export async function GET() {
  const session = await getStudentSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const student = await prisma.user.findFirst({
    where: { id: session.userId, role: 'STUDENT' },
    select: {
      schoolId: true,
      admissionNo: true,
      schoolSection: { select: { grade: true, label: true } },
      school: { select: { name: true, logoUrl: true } },
    },
  })
  if (!student) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (student.schoolId !== null) {
    return NextResponse.json({
      linked: true,
      school: { name: student.school?.name ?? '', logoUrl: student.school?.logoUrl ?? null },
      section: student.schoolSection ? `${student.schoolSection.grade}-${student.schoolSection.label}` : null,
      admissionNo: student.admissionNo,
    })
  }
  const request = await prisma.schoolLinkRequest.findFirst({
    where: { userType: 'student', userId: session.userId, status: { in: ['PENDING_SCHOOL', 'PENDING_PLATFORM'] } },
    include: { school: { select: { name: true, logoUrl: true } } },
    orderBy: { createdAt: 'desc' },
  })
  return NextResponse.json(request ? {
    linked: false,
    pending: {
      id: request.id.toString(),
      status: request.status,
      school: { name: request.school.name, logoUrl: request.school.logoUrl },
      admissionNo: request.admissionNo,
    },
  } : { linked: false, pending: null })
}

export async function POST(request: NextRequest) {
  const session = await getStudentSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const limit = await checkStudentSchoolLinkRateLimit(session.userId)
  if (!limit.allowed) return NextResponse.json({ error: 'Too many school link requests. Please try again later.' }, { status: 429 })
  let body: Record<string, unknown>
  try {
    const value: unknown = await request.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid')
    body = value as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (typeof body.codeOrToken !== 'string' || typeof body.admissionNo !== 'string') {
    return NextResponse.json({ error: 'School code or invite link and admission number are required.' }, { status: 400 })
  }
  const admissionNo = normaliseAdmissionNo(body.admissionNo)
  if (!admissionNo || admissionNo.length > 40 || !/^[A-Za-z0-9/_-]+$/.test(admissionNo)) {
    return NextResponse.json({ error: 'Enter a valid admission number.' }, { status: 400 })
  }
  if (body.sectionId !== undefined && (typeof body.sectionId !== 'string' || !/^\d+$/.test(body.sectionId))) {
    return NextResponse.json({ error: 'Invalid section.' }, { status: 400 })
  }
  try {
    const targetValue = body.codeOrToken.trim()
    const target = await resolveJoinTarget({
      schoolCode: /^SCH[A-Z2-9]{6}$/.test(targetValue.toUpperCase()) ? targetValue : undefined,
      token: /^SCH[A-Z2-9]{6}$/.test(targetValue.toUpperCase()) ? undefined : targetValue,
      role: 'STUDENT',
    })
    if (body.sectionId) {
      const activeYear = await prisma.academicYear.findFirst({
        where: { schoolId: target.school.id, status: 'ACTIVE' },
        select: { id: true },
      })
      const section = activeYear ? await prisma.schoolSection.findFirst({
        where: { id: BigInt(body.sectionId as string), schoolId: target.school.id, academicYearId: activeYear.id },
        select: { id: true },
      }) : null
      if (!section) return NextResponse.json({ error: 'Choose a section from the active academic year.' }, { status: 400 })
    }
    const result = await createLinkRequest({
      userType: 'student',
      userId: session.userId,
      schoolId: target.school.id,
      admissionNo,
      sectionId: typeof body.sectionId === 'string' ? BigInt(body.sectionId) : target.invite?.sectionId ?? null,
      initiatedBy: 'USER',
    })
    const admins = await prisma.schoolAdmin.findMany({
      where: { schoolId: target.school.id },
      select: { id: true, email: true },
    })
    const template = renderSchoolEmail({
      type: 'LINK_REQUEST_PENDING',
      schoolName: target.school.name,
      message: 'A student asked to link their account to your school. Review the request in the school portal.',
    })
    for (const admin of admins) {
      await sendSchoolEmail({
        type: 'LINK_REQUEST_PENDING',
        to: admin.email,
        schoolId: target.school.id,
        dedupeKey: `LINK_REQUEST_PENDING:${result.id}:${admin.id}`,
        ...template,
      })
    }
    return NextResponse.json({ id: result.id, status: result.status }, { status: 201 })
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? String((error as { code: unknown }).code) : ''
    const status = code === 'ALREADY_LINKED' || code === 'P2002' ? 409 : code === 'SCHOOL_UNAVAILABLE' ? 400 : 400
    return NextResponse.json({
      error: status === 409 ? 'This account is already linked or has a pending request.' : 'Unable to submit the school link request.',
    }, { status })
  }
}

export async function DELETE() {
  const session = await getStudentSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const pending = await prisma.schoolLinkRequest.findFirst({
    where: { userType: 'student', userId: session.userId, status: { in: ['PENDING_SCHOOL', 'PENDING_PLATFORM'] } },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  })
  if (!pending) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  await prisma.schoolLinkRequest.updateMany({
    where: { id: pending.id, status: { in: ['PENDING_SCHOOL', 'PENDING_PLATFORM'] } },
    data: { status: 'CANCELLED' },
  })
  return NextResponse.json({ ok: true })
}
