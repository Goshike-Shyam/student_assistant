import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { requirePlatformAdmin } from '@/lib/admin-school-api'

export async function GET(request: NextRequest) {
  const access = await requirePlatformAdmin()
  if (access.response) return access.response
  const decided = request.nextUrl.searchParams.get('tab') === 'decided'
  const statuses = decided
    ? ['APPROVED', 'REJECTED', 'FAILED', 'CANCELLED']
    : ['PENDING_PLATFORM']
  const [rows, pendingCount] = await Promise.all([
    prisma.schoolLinkRequest.findMany({
      where: { status: { in: statuses } },
      include: {
        school: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
    }),
    prisma.schoolLinkRequest.count({ where: { status: 'PENDING_PLATFORM' } }),
  ])
  const requests = await Promise.all(rows.map(async (row) => {
    const user = row.userType === 'student'
      ? await prisma.user.findFirst({
          where: { id: row.userId, role: 'STUDENT' },
          select: { name: true, email: true },
        })
      : /^\d+$/.test(row.userId)
        ? await prisma.teacher.findUnique({
            where: { id: BigInt(row.userId) },
            select: { name: true, email: true },
          })
        : null
    const section = row.sectionId
      ? await prisma.schoolSection.findUnique({
          where: { id: row.sectionId },
          select: { grade: true, label: true },
        })
      : null
    return {
      id: row.id.toString(),
      type: row.userType,
      userId: row.userId,
      name: user?.name ?? '',
      email: user?.email ?? '',
      school: { id: row.school.id.toString(), name: row.school.name },
      admissionNo: row.admissionNo,
      section: section ? `${section.grade}-${section.label}` : null,
      planSnapshot: row.planSnapshot,
      requestedAt: row.createdAt,
      schoolNote: row.schoolNote,
      status: row.status,
      decisionMode: row.decisionMode,
      platformNote: row.platformNote,
      error: row.error,
    }
  }))
  return NextResponse.json({ requests, pendingCount })
}
