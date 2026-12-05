import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { requireSchool, validSchoolGrade } from '@/lib/school-guard'

export async function GET(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const params = request.nextUrl.searchParams
  const query = params.get('q')?.trim() ?? ''
  const grade = params.get('grade')
  const sectionId = params.get('sectionId')
  const page = Number(params.get('page') ?? '1')
  if (grade && !validSchoolGrade(grade)) return NextResponse.json({ error: 'Invalid grade' }, { status: 400 })
  if (sectionId && !/^\d+$/.test(sectionId)) return NextResponse.json({ error: 'Invalid section id' }, { status: 400 })
  if (!Number.isInteger(page) || page < 1) return NextResponse.json({ error: 'Invalid page' }, { status: 400 })
  if (sectionId) {
    const section = await prisma.schoolSection.findFirst({
      where: { id: BigInt(sectionId), schoolId: guarded.context.schoolId },
      select: { id: true },
    })
    if (!section) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  const where = {
    schoolId: guarded.context.schoolId,
    role: 'STUDENT' as const,
    ...(grade ? { grade: Number(grade) } : {}),
    ...(sectionId ? { sectionId: BigInt(sectionId) } : {}),
    ...(query ? {
      OR: [
        { name: { contains: query, mode: 'insensitive' as const } },
        { admissionNo: { contains: query, mode: 'insensitive' as const } },
      ],
    } : {}),
  }
  const total = await prisma.user.count({ where })
  const students = await prisma.user.findMany({
    where,
    select: {
      id: true,
      name: true,
      admissionNo: true,
      grade: true,
      subscriptionStatus: true,
      schoolSection: { select: { id: true, grade: true, label: true } },
    },
    orderBy: { name: 'asc' },
    skip: (page - 1) * 25,
    take: 25,
  })
  return NextResponse.json({
    students: students.map((student) => ({
      id: student.id,
      name: student.name,
      admissionNo: student.admissionNo,
      grade: student.grade,
      section: student.schoolSection ? {
        id: student.schoolSection.id.toString(),
        label: `${student.schoolSection.grade}-${student.schoolSection.label}`,
      } : null,
      status: student.subscriptionStatus,
    })),
    page,
    pageSize: 25,
    total,
    totalPages: Math.ceil(total / 25),
  })
}
