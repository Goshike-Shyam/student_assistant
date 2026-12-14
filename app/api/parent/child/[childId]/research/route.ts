import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getSubjectLabel } from '@/lib/subjects/config'
import { getParentSession } from '@/lib/parent-auth'
import { getLinkedChildrenForParent } from '@/lib/parent-children'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ childId: string }> },
) {
  const { childId } = await params
  const session = await getParentSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const parentUser = await prisma.user.findUnique({
    where: { id: session.parentId },
    select: { email: true, familyCode: true, familyCodeActive: true },
  })
  if (!parentUser) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const children = await getLinkedChildrenForParent(parentUser)
  const child = children.find((item) => item.id === childId)
  if (!child) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const queries = await prisma.searchQuery.findMany({
    where: { studentId: child.id },
    select: {
      id: true,
      query: true,
      subject: true,
      isFlagged: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })

  return NextResponse.json({
    queries: queries.map((query) => ({
      id: query.id,
      text: query.query,
      subject: getSubjectLabel(query.subject ?? '') ?? query.subject,
      isFlagged: query.isFlagged,
      date: query.createdAt.toISOString(),
    })),
  })
}