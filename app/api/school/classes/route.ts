import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { requireSchool } from '@/lib/school-guard'
import { getSubjectLabel } from '@/lib/subjects/config'

export async function GET(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const classes = await prisma.schoolClass.findMany({
    where: { schoolId: guarded.context.schoolId },
    include: {
      section: { include: { academicYear: { select: { label: true, status: true } } } },
      teacher: { select: { id: true, name: true, email: true } },
      teacherClass: {
        include: {
          subjects: { select: { subjectName: true } },
          _count: { select: { enrollments: true } },
        },
      },
    },
    orderBy: [{ section: { grade: 'asc' } }, { section: { label: 'asc' } }, { subjectId: 'asc' }],
  })
  const groups = new Map<string, {
    section: { id: string; grade: string; label: string; board: string; academicYear: string }
    classes: Array<{ id: string; subjectId: string; subject: string; teacher: { id: string; name: string; email: string } | null; studentCount: number }>
  }>()
  for (const schoolClass of classes) {
    const sectionId = schoolClass.section.id.toString()
    let group = groups.get(sectionId)
    if (!group) {
      group = {
        section: {
          id: sectionId,
          grade: schoolClass.section.grade,
          label: schoolClass.section.label,
          board: schoolClass.section.board,
          academicYear: schoolClass.section.academicYear.label,
        },
        classes: [],
      }
      groups.set(sectionId, group)
    }
    group.classes.push({
      id: schoolClass.id.toString(),
      subjectId: schoolClass.subjectId,
      subject: getSubjectLabel(schoolClass.subjectId),
      teacher: schoolClass.teacher ? { ...schoolClass.teacher, id: schoolClass.teacher.id.toString() } : null,
      studentCount: schoolClass.teacherClass?._count.enrollments ?? 0,
    })
  }
  return NextResponse.json([...groups.values()])
}
