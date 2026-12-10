import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { requireSchool } from '@/lib/school-guard'

export async function GET(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const requests = await prisma.schoolLinkRequest.findMany({
    where: { schoolId: guarded.context.schoolId, status: 'PENDING_SCHOOL' },
    orderBy: { createdAt: 'asc' },
    take: 200,
  })
  const users = await Promise.all(requests.map(async (row) => {
    if (row.userType === 'student') {
      const user = await prisma.user.findFirst({
        where: { id: row.userId, role: 'STUDENT' },
        select: { name: true, email: true },
      })
      return { ...row, name: user?.name ?? '', email: user?.email ?? '' }
    }
    const teacher = /^\d+$/.test(row.userId)
      ? await prisma.teacher.findUnique({ where: { id: BigInt(row.userId) }, select: { name: true, email: true } })
      : null
    return { ...row, name: teacher?.name ?? '', email: teacher?.email ?? '' }
  }))
  return NextResponse.json(users.map((row) => ({
    id: row.id.toString(),
    type: row.userType,
    userId: row.userId,
    name: row.name,
    email: row.email,
    admissionNo: row.admissionNo,
    sectionId: row.sectionId?.toString() ?? null,
    status: row.status,
    hasPaidPlan: row.hasPaidPlan,
    planSnapshot: row.planSnapshot,
    requestedAt: row.createdAt,
  })))
}
