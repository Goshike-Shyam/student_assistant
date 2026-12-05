import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { requireSchool } from '@/lib/school-guard'

export async function GET(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const schoolId = guarded.context.schoolId
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { name: true, city: true, boards: true, logoUrl: true, licence: { select: { maxStudents: true } } },
  })
  if (!school) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const approvedTeachers = await prisma.teacher.count({ where: { schoolId, schoolStatus: 'APPROVED' } })
  const pendingTeachers = await prisma.joinRequest.count({ where: { schoolId, status: 'PENDING' } })
  const students = await prisma.user.count({ where: { schoolId, role: 'STUDENT' } })
  const sections = await prisma.schoolSection.count({ where: { schoolId } })
  const classesWithoutTeacher = await prisma.schoolClass.count({ where: { schoolId, teacherId: null } })
  const classes = await prisma.schoolClass.count({ where: { schoolId } })
  const assignedClasses = await prisma.schoolClass.count({ where: { schoolId, teacherId: { not: null } } })
  const gradeSubjects = await prisma.schoolGradeSubject.count({ where: { schoolId } })
  const activeYear = await prisma.academicYear.findFirst({ where: { schoolId, status: 'ACTIVE' }, select: { id: true } })
  const inviteCount = await prisma.schoolInvite.count({ where: { schoolId } })

  return NextResponse.json({
    school: { name: school.name },
    seatsUsed: students,
    maxStudents: school.licence?.maxStudents ?? 0,
    teachers: approvedTeachers,
    pendingTeachers,
    students,
    sections,
    classesWithoutTeacher,
    checklist: {
      profile: Boolean(school.name && school.boards),
      logo: Boolean(school.logoUrl),
      academicYear: Boolean(activeYear),
      gradeSubjects: gradeSubjects > 0,
      sections: sections > 0,
      classesGenerated: classes > 0,
      teachersLinked: approvedTeachers > 0,
      classesAssigned: assignedClasses > 0,
      invitesCreated: inviteCount > 0,
    },
  })
}
