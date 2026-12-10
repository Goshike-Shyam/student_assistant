import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { assertNoRollover, requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'

interface RouteContext { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const { id } = await params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const section = await prisma.schoolSection.findFirst({
    where: { id: BigInt(id), schoolId: guarded.context.schoolId },
    include: { academicYear: { select: { label: true } } },
  })
  if (!section) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({
    id: section.id.toString(),
    grade: section.grade,
    label: section.label,
    board: section.board,
    academicYear: section.academicYear.label,
  })
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const rolloverResponse = await assertNoRollover(guarded.context.schoolId)
  if (rolloverResponse) return rolloverResponse
  const { id } = await params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const section = await prisma.schoolSection.findFirst({
      where: { id: BigInt(id), schoolId: guarded.context.schoolId },
      select: { id: true },
    })
    if (!section) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const students = await prisma.user.count({
      where: { sectionId: section.id, schoolId: guarded.context.schoolId, role: 'STUDENT' },
    })
    const assignedClasses = await prisma.schoolClass.count({
      where: { sectionId: section.id, schoolId: guarded.context.schoolId, teacherId: { not: null } },
    })
    if (students > 0 || assignedClasses > 0) {
      return NextResponse.json({ error: 'Section still has students or assigned classes' }, { status: 409 })
    }
    const deleted = await prisma.schoolSection.deleteMany({
      where: { id: section.id, schoolId: guarded.context.schoolId },
    })
    if (deleted.count !== 1) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'SECTION_DELETED', target: id })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return schoolApiError(error, 'school/sections DELETE')
  }
}
