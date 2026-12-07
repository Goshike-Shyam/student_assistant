import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { getAdminSession } from '@/lib/admin-auth'
import { getOwnedChildAccess } from '@/lib/parent-child-guard'
import { getParentSession } from '@/lib/parent-auth'
import { getStudentSession } from '@/lib/student-session'

export const dynamic = 'force-dynamic'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params
    const [studentSession, parentSession, parentAccess, adminSession] = await Promise.all([
      getStudentSession(),
      getParentSession(),
      getOwnedChildAccess(id),
      getAdminSession(),
    ])

    const isStudent = studentSession?.userId === id
    const isLinkedParent = Boolean(parentAccess.child)
    if (!isStudent && !isLinkedParent && !adminSession) {
      const hasSession = Boolean(studentSession || parentSession || adminSession)
      return NextResponse.json(
        { error: hasSession ? 'Forbidden' : 'Unauthorized' },
        { status: hasSession ? 403 : 401 },
      )
    }

    const childSubjects = await prisma.childSubject.findMany({
      where: { childId: id },
      select: { subjectName: true },
      orderBy: { createdAt: 'asc' },
    })
    const subjects = childSubjects.map(({ subjectName }) => subjectName)

    return NextResponse.json({ subjects }, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    })
  } catch (error) {
    console.error('[GET /api/users/:id/subjects] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
