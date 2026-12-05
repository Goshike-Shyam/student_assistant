import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { authorizeStudentResource } from '@/lib/student-resource-auth'
import { getSubjectLabel } from '@/lib/subjects/config'

export const dynamic = 'force-dynamic'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params
    const access = await authorizeStudentResource(id)
    if (!access.authorized) return access.response

    const childSubjects = await prisma.childSubject.findMany({
      where: { childId: id },
      select: { subjectName: true },
      orderBy: { subjectName: 'asc' },
    })
    const subjects = childSubjects.map(
      ({ subjectName }) => getSubjectLabel(subjectName) ?? subjectName,
    )

    return NextResponse.json(
      { subjects, count: subjects.length },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    )
  } catch (error) {
    console.error('[GET /api/users/:id/subjects] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
