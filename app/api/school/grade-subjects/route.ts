import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { boardBelongsToSchool, requireSchool, validSchoolGrade, validSchoolSubjectIds } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'

export async function GET(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const grade = request.nextUrl.searchParams.get('grade')
  const board = request.nextUrl.searchParams.get('board')
  if (grade && !validSchoolGrade(grade)) return NextResponse.json({ error: 'Invalid grade' }, { status: 400 })
  const school = await prisma.school.findUnique({ where: { id: guarded.context.schoolId }, select: { boards: true } })
  if (!school) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (board && !boardBelongsToSchool(board, school.boards)) return NextResponse.json({ error: 'Board is not configured for this school' }, { status: 400 })
  const rows = await prisma.schoolGradeSubject.findMany({
    where: {
      schoolId: guarded.context.schoolId,
      ...(grade ? { grade } : {}),
      ...(board ? { board } : {}),
    },
    orderBy: [{ grade: 'asc' }, { board: 'asc' }, { subjectId: 'asc' }],
    select: { id: true, grade: true, board: true, subjectId: true },
  })
  return NextResponse.json(rows.map((row) => ({ ...row, id: row.id.toString() })))
}

export async function PUT(request: NextRequest) {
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
  if (!validSchoolGrade(body.grade)) return NextResponse.json({ error: 'Grade must be between 1 and 12' }, { status: 400 })
  const school = await prisma.school.findUnique({ where: { id: guarded.context.schoolId }, select: { boards: true } })
  if (!school) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (!boardBelongsToSchool(body.board, school.boards)) return NextResponse.json({ error: 'Board is not configured for this school' }, { status: 400 })
  if (!validSchoolSubjectIds(body.subjectIds, body.board, body.grade)) return NextResponse.json({ error: 'Subjects must match the selected board and grade' }, { status: 400 })
  const subjectIds = body.subjectIds
  try {
    await prisma.$transaction(async (tx) => {
      await tx.schoolGradeSubject.deleteMany({
        where: { schoolId: guarded.context.schoolId, grade: body.grade as string, board: body.board as string },
      })
      await tx.schoolGradeSubject.createMany({
        data: subjectIds.map((subjectId) => ({
          schoolId: guarded.context.schoolId,
          grade: body.grade as string,
          board: body.board as string,
          subjectId,
        })),
      })
    })
    logSchoolAudit({ actorType: 'SCHOOL_ADMIN', actorId: guarded.context.adminId.toString(), schoolId: guarded.context.schoolId, action: 'GRADE_SUBJECTS_REPLACED', target: `${body.grade}-${body.board}` })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return schoolApiError(error, 'school/grade-subjects PUT')
  }
}
