import { NextResponse } from 'next/server'
import { getAdminSession } from '@/lib/admin-auth'
import { getOwnedChildAccess } from '@/lib/parent-child-guard'
import { prisma } from '@/lib/prismaClient'
import { getStudentSession } from '@/lib/student-session'

type StudentRecord = {
  id: string
  grade: number | null
  curriculum: string | null
}

type StudentAccessResult =
  | { authorized: true; student: StudentRecord }
  | { authorized: false; response: NextResponse }

export async function authorizeStudentResource(studentId: string): Promise<StudentAccessResult> {
  const student = await prisma.user.findUnique({
    where: { id: studentId },
    select: { id: true, role: true, grade: true, curriculum: true },
  })

  if (!student || student.role !== 'STUDENT') {
    return {
      authorized: false,
      response: NextResponse.json({ error: 'User not found' }, { status: 404 }),
    }
  }

  const [studentSession, adminSession] = await Promise.all([
    getStudentSession(),
    getAdminSession(),
  ])

  if (studentSession?.userId === studentId || adminSession) {
    return {
      authorized: true,
      student: {
        id: student.id,
        grade: student.grade,
        curriculum: student.curriculum,
      },
    }
  }

  const parentAccess = await getOwnedChildAccess(studentId)
  if (parentAccess.child) {
    return {
      authorized: true,
      student: {
        id: student.id,
        grade: student.grade,
        curriculum: student.curriculum,
      },
    }
  }

  const authenticatedButNotAuthorized = Boolean(studentSession) || !parentAccess.unauthorized
  return {
    authorized: false,
    response: NextResponse.json(
      { error: authenticatedButNotAuthorized ? 'Forbidden' : 'Unauthorized' },
      { status: authenticatedButNotAuthorized ? 403 : 401 },
    ),
  }
}
