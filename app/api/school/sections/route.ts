import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { assertNoRollover, boardBelongsToSchool, requireSchool, validSchoolGrade, validSectionLabel } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'

export async function GET(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const sections = await prisma.schoolSection.findMany({
    where: { schoolId: guarded.context.schoolId },
    include: {
      academicYear: { select: { label: true, status: true } },
      _count: { select: { classes: true } },
    },
    orderBy: [{ grade: 'asc' }, { label: 'asc' }],
  })
  const studentCounts = await prisma.user.groupBy({
    by: ['sectionId'],
    where: { schoolId: guarded.context.schoolId, role: 'STUDENT', sectionId: { in: sections.map((section) => section.id) } },
    _count: { _all: true },
  })
  const counts = new Map(studentCounts.map((row) => [row.sectionId?.toString(), row._count._all]))
  return NextResponse.json(sections.map((section) => ({
    id: section.id.toString(),
    grade: section.grade,
    label: section.label,
    board: section.board,
    academicYearId: section.academicYearId.toString(),
    academicYear: section.academicYear,
    studentCount: counts.get(section.id.toString()) ?? 0,
    classCount: section._count.classes,
  })))
}

export async function POST(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const rolloverResponse = await assertNoRollover(guarded.context.schoolId)
  if (rolloverResponse) return rolloverResponse
  let body: Record<string, unknown>
  try {
    const value: unknown = await request.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid')
    body = value as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (!validSchoolGrade(body.grade)) return NextResponse.json({ error: 'Grade must be between 1 and 12' }, { status: 400 })
  if (!Array.isArray(body.labels) || body.labels.length === 0 || !body.labels.every(validSectionLabel)) {
    return NextResponse.json({ error: 'Provide section labels using 1-10 letters or numbers' }, { status: 400 })
  }
  const labels = body.labels.map((label) => label.toUpperCase())
  if (new Set(labels).size !== labels.length) return NextResponse.json({ error: 'Section labels must be unique' }, { status: 409 })

  const school = await prisma.school.findUnique({ where: { id: guarded.context.schoolId }, select: { boards: true } })
  if (!school) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (!boardBelongsToSchool(body.board, school.boards)) return NextResponse.json({ error: 'Board is not configured for this school' }, { status: 400 })
  const activeYear = await prisma.academicYear.findFirst({
    where: { schoolId: guarded.context.schoolId, status: 'ACTIVE' },
    select: { id: true },
  })
  if (!activeYear) return NextResponse.json({ error: 'Create an academic year first' }, { status: 409 })

  try {
    const existing = await prisma.schoolSection.findMany({
      where: { academicYearId: activeYear.id, grade: body.grade, label: { in: labels } },
      select: { label: true },
    })
    if (existing.length > 0) return NextResponse.json({ error: `Section ${existing[0].label} already exists` }, { status: 409 })
    await prisma.schoolSection.createMany({
      data: labels.map((label) => ({
        schoolId: guarded.context.schoolId,
        academicYearId: activeYear.id,
        grade: body.grade as string,
        board: body.board as string,
        label,
      })),
    })
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'SECTIONS_CREATED', target: `${body.grade}-${labels.join(',')}` })
    return NextResponse.json({ created: labels.length }, { status: 201 })
  } catch (error) {
    return schoolApiError(error, 'school/sections POST')
  }
}
