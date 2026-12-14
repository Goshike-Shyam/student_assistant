import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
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

  const warnings = await prisma.searchQuery.findMany({
    where: {
      studentId: child.id,
      OR: [
        { isFlagged: true },
        { flagReason: { not: null } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: {
      id: true,
      query: true,
      flagReason: true,
      createdAt: true,
    },
  })

  console.log('[ParentWarnings]', {
    childId: child.id,
    childName: child.name,
    warningCount: warnings.length,
  })

  return NextResponse.json({
    warnings: warnings.map((warning) => ({
      id: warning.id,
      queryText: warning.query.slice(0, 80) + (warning.query.length > 80 ? '...' : ''),
      flagReason: warning.flagReason ?? 'Sensitive content blocked',
      date: warning.createdAt.toISOString(),
    })),
    totalCount: warnings.length,
  })
}
