import { prisma } from '@/lib/prismaClient'

export interface ParentChildLookupUser {
  email: string
  familyCode?: string | null
  familyCodeActive?: boolean | null
}

export interface LinkedParentChild {
  id: string
  name: string
  grade: number | null
  curriculum: 'CBSE' | 'ICSE' | 'STATE_BOARD' | 'INTERNATIONAL' | 'COMMON_CORE' | 'OTHER' | null
  parentEmail: string | null
  createdAt: Date
  childSubjects: Array<{ subjectName: string }>
}

export async function getLinkedChildrenForParent(
  parentUser: ParentChildLookupUser,
): Promise<LinkedParentChild[]> {
  const parentEmail = parentUser.email?.trim()
  if (!parentEmail) return []

  const conditions: Array<Record<string, unknown>> = [
    {
      parentEmail: {
        equals: parentEmail,
        mode: 'insensitive',
      },
    },
  ]

  const familyCode = parentUser.familyCode?.trim()
  if (parentUser.familyCodeActive && familyCode) {
    conditions.push({
      familyCode: {
        equals: familyCode,
        mode: 'insensitive',
      },
    })
  }

  return prisma.user.findMany({
    where: {
      role: 'STUDENT',
      OR: conditions,
    },
    select: {
      id: true,
      name: true,
      grade: true,
      curriculum: true,
      parentEmail: true,
      createdAt: true,
      childSubjects: {
        select: { subjectName: true },
        orderBy: { subjectName: 'asc' },
      },
    },
    orderBy: { name: 'asc' },
  })
}
