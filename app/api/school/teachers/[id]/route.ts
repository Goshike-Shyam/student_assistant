import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { requireSchool } from '@/lib/school-guard'

interface RouteContext { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const { id } = await params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const teacher = await prisma.teacher.findFirst({
    where: { id: BigInt(id), schoolId: guarded.context.schoolId },
    select: {
      id: true,
      name: true,
      email: true,
      schoolStatus: true,
      _count: { select: { schoolClasses: true } },
    },
  })
  if (!teacher) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({
    id: teacher.id.toString(),
    name: teacher.name,
    email: teacher.email,
    status: teacher.schoolStatus,
    assignedClassCount: teacher._count.schoolClasses,
  })
}
