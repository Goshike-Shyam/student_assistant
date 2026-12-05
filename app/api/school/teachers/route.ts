import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { requireSchool } from '@/lib/school-guard'
import { schoolApiError } from '@/lib/school-api'

export async function GET(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const teachers = await prisma.teacher.findMany({
    where: { schoolId: guarded.context.schoolId },
    select: {
      id: true,
      name: true,
      email: true,
      schoolStatus: true,
      _count: { select: { schoolClasses: true } },
    },
    orderBy: { name: 'asc' },
  })
  const pending = await prisma.joinRequest.findMany({
    where: { schoolId: guarded.context.schoolId, status: 'PENDING' },
    include: { teacher: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: 'asc' },
  })
  return NextResponse.json({
    teachers: teachers.map((teacher) => ({
      id: teacher.id.toString(),
      name: teacher.name,
      email: teacher.email,
      status: teacher.schoolStatus,
      assignedClassCount: teacher._count.schoolClasses,
    })),
    pending: pending.map((requestRow) => ({
      id: requestRow.id.toString(),
      teacherId: requestRow.teacher.id.toString(),
      name: requestRow.teacher.name,
      email: requestRow.teacher.email,
      createdAt: requestRow.createdAt,
    })),
  })
}
