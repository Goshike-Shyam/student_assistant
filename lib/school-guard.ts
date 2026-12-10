import { NextResponse } from 'next/server'
import { getSchoolSession } from '@/lib/school-auth'
import { prisma } from '@/lib/prismaClient'
import { getSubjectsFor } from '@/lib/subjects/config'

export type SchoolContext = {
  adminId: bigint
  schoolId: bigint
}

export type SchoolGuardResult =
  | { ok: true; context: SchoolContext }
  | { ok: false; response: NextResponse }

export async function assertNoRollover(schoolId: bigint): Promise<NextResponse | null> {
  const rows = await prisma.$queryRaw<Array<{ in_progress: boolean }>>`
    SELECT EXISTS (
      SELECT 1
      FROM school_rollovers
      WHERE school_id = ${schoolId}
        AND status = 'RUNNING'
    ) AS in_progress
  `
  if (!rows[0]?.in_progress) return null
  return NextResponse.json(
    {
      code: 'ROLLOVER_IN_PROGRESS',
      message: 'Your school is updating its academic year. Please try again later.',
    },
    { status: 409 },
  )
}

export async function requireSchool(_request?: Request): Promise<SchoolGuardResult> {
  const session = await getSchoolSession()
  if (!session) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorised' }, { status: 401 }) }
  }

  const adminId = BigInt(session.sub)
  const schoolId = BigInt(session.schoolId)
  const admin = await prisma.schoolAdmin.findFirst({
    where: { id: adminId, schoolId },
    select: { school: { select: { status: true } } },
  })
  if (!admin) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorised' }, { status: 401 }) }
  }
  if (admin.school.status === 'SUSPENDED') {
    return { ok: false, response: NextResponse.json({ error: 'School account is suspended' }, { status: 403 }) }
  }

  return { ok: true, context: { adminId, schoolId } }
}

export function validSchoolGrade(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[1-9]|1[0-2])$/.test(value)
}

export function validSectionLabel(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9]{1,10}$/i.test(value)
}

export function schoolBoards(value: string): string[] {
  return value.split(',').map((board) => board.trim()).filter(Boolean)
}

export function boardBelongsToSchool(board: unknown, boards: string): board is string {
  return typeof board === 'string' && schoolBoards(boards).includes(board)
}

export function validSchoolSubjectIds(subjectIds: unknown, board: string, grade: string): subjectIds is string[] {
  if (!Array.isArray(subjectIds) || !subjectIds.every((id) => typeof id === 'string')) {
    return false
  }
  const allowed = new Set(getSubjectsFor(board, grade).flatMap((group) => group.subjects.map((subject) => subject.id)))
  return subjectIds.every((id) => allowed.has(id))
}
