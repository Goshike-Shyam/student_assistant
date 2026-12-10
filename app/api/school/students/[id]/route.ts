import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { normaliseAdmissionNo } from '@/lib/school-student-id'
import { assertNoRollover, requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'
import { applyStudentToSection, removeStudentFromSchool } from '@/lib/school-sync'

interface RouteContext { params: Promise<{ id: string }> }

async function readBody(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = await request.json()
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
  } catch {
    return null
  }
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const student = await prisma.user.findFirst({
    where: { id, schoolId: guarded.context.schoolId, role: 'STUDENT' },
    select: {
      id: true,
      name: true,
      admissionNo: true,
      grade: true,
      subscriptionStatus: true,
      schoolSection: { select: { id: true, grade: true, label: true } },
    },
  })
  if (!student) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({
    id: student.id,
    name: student.name,
    admissionNo: student.admissionNo,
    grade: student.grade,
    status: student.subscriptionStatus,
    section: student.schoolSection ? {
      id: student.schoolSection.id.toString(),
      label: `${student.schoolSection.grade}-${student.schoolSection.label}`,
    } : null,
  })
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const rolloverResponse = await assertNoRollover(guarded.context.schoolId)
  if (rolloverResponse) return rolloverResponse
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const body = await readBody(request)
  if (!body) return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  const student = await prisma.user.findFirst({
    where: { id, schoolId: guarded.context.schoolId, role: 'STUDENT' },
    select: { id: true },
  })
  if (!student) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const data: { name?: string; admissionNo?: string | null } = {}
  if ('name' in body) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 150) {
      return NextResponse.json({ error: 'Name must be 1-150 characters' }, { status: 400 })
    }
    data.name = body.name.trim()
  }
  if ('admissionNo' in body) {
    if (body.admissionNo !== null && typeof body.admissionNo !== 'string') {
      return NextResponse.json({ error: 'Admission number must be text' }, { status: 400 })
    }
    const admissionNo = typeof body.admissionNo === 'string' ? normaliseAdmissionNo(body.admissionNo) : ''
    if (admissionNo.length > 40) return NextResponse.json({ error: 'Admission number must be at most 40 characters' }, { status: 400 })
    if (admissionNo) {
      const duplicate = await prisma.user.findFirst({
        where: { schoolId: guarded.context.schoolId, role: 'STUDENT', admissionNo, id: { not: id } },
        select: { id: true },
      })
      if (duplicate) return NextResponse.json({ error: 'Admission number is already in use' }, { status: 409 })
    }
    data.admissionNo = admissionNo || null
  }
  const hasSection = 'sectionId' in body
  let sectionId: bigint | null = null
  if (hasSection && body.sectionId !== null) {
    if (typeof body.sectionId !== 'string' || !/^\d+$/.test(body.sectionId)) {
      return NextResponse.json({ error: 'Invalid section id' }, { status: 400 })
    }
    sectionId = BigInt(body.sectionId)
    const section = await prisma.schoolSection.findFirst({
      where: { id: sectionId, schoolId: guarded.context.schoolId },
      select: { id: true },
    })
    if (!section) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  if (Object.keys(data).length === 0 && !hasSection) return NextResponse.json({ error: 'No valid fields provided' }, { status: 400 })
  try {
    if (Object.keys(data).length > 0) {
      const updated = await prisma.user.updateMany({
        where: { id, schoolId: guarded.context.schoolId, role: 'STUDENT' },
        data,
      })
      if (updated.count !== 1) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    if (hasSection) await applyStudentToSection(guarded.context.schoolId, id, sectionId)
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'STUDENT_UPDATED', target: id })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return schoolApiError(error, 'school/students PATCH')
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const rolloverResponse = await assertNoRollover(guarded.context.schoolId)
  if (rolloverResponse) return rolloverResponse
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    await removeStudentFromSchool(guarded.context.schoolId, id)
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'STUDENT_REMOVED', target: id })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return schoolApiError(error, 'school/students DELETE')
  }
}
