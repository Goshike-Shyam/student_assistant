import { CurriculumType, Prisma } from '@prisma/client'
import { prisma } from '@/lib/prismaClient'
import { invalidateStudentCache } from '@/lib/cache/session-cache'
import { getSubjectLabel } from '@/lib/subjects/config'

export class SchoolRecordNotFoundError extends Error {
  constructor() {
    super('School record not found')
    this.name = 'SchoolRecordNotFoundError'
  }
}

function toCurriculum(board: string): CurriculumType {
  const value = board.trim().toUpperCase()
  if (value === 'CBSE') return 'CBSE'
  if (value === 'ICSE') return 'ICSE'
  if (value === 'STATE' || value === 'STATE_BOARD') return 'STATE_BOARD'
  if (value === 'INTERNATIONAL' || value === 'IGCSE') return 'INTERNATIONAL'
  if (value === 'COMMON_CORE') return 'COMMON_CORE'
  if (value === 'OTHER') return 'OTHER'
  throw new Error(`Unsupported school board: ${board}`)
}

async function syncClassEnrollmentsInTransaction(
  tx: Prisma.TransactionClient,
  schoolId: bigint,
  schoolClassId: bigint,
): Promise<void> {
  const schoolClass = await tx.schoolClass.findFirst({
    where: { id: schoolClassId, schoolId },
    select: { schoolId: true, sectionId: true, teacherClassId: true },
  })
  if (!schoolClass) throw new SchoolRecordNotFoundError()
  if (!schoolClass.teacherClassId) return

  await tx.$executeRaw(Prisma.sql`
    INSERT INTO public.class_enrollments (class_id, child_id)
    SELECT ${schoolClass.teacherClassId}, student.id
    FROM public."User" AS student
    WHERE student.school_id = ${schoolClass.schoolId}
      AND student.section_id = ${schoolClass.sectionId}
      AND student.role = 'STUDENT'
      AND NOT EXISTS (
        SELECT 1
        FROM public.class_enrollments AS enrollment
        WHERE enrollment.class_id = ${schoolClass.teacherClassId}
          AND enrollment.child_id = student.id
      )
  `)
}

export async function generateClasses(
  schoolId: bigint,
  yearId: bigint,
  sectionId?: bigint,
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const year = await tx.academicYear.findFirst({ where: { id: yearId, schoolId } })
    if (!year) throw new SchoolRecordNotFoundError()

    const sections = await tx.schoolSection.findMany({
      where: { schoolId, academicYearId: yearId, ...(sectionId ? { id: sectionId } : {}) },
      select: { id: true, grade: true, board: true },
      orderBy: [{ grade: 'asc' }, { label: 'asc' }],
    })
    if (sectionId && sections.length === 0) throw new SchoolRecordNotFoundError()

    let createdCount = 0
    for (const section of sections) {
      const subjects = await tx.schoolGradeSubject.findMany({
        where: { schoolId, grade: section.grade, board: section.board },
        select: { subjectId: true },
      })
      if (subjects.length === 0) continue
      const created = await tx.schoolClass.createMany({
        data: subjects.map(({ subjectId }) => ({
          schoolId,
          sectionId: section.id,
          subjectId,
        })),
        skipDuplicates: true,
      })
      createdCount += created.count
    }
    return createdCount
  })
}

export async function assignTeacher(schoolId: bigint, schoolClassId: bigint, teacherId: bigint): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const schoolClass = await tx.schoolClass.findFirst({
      where: { id: schoolClassId, schoolId },
      include: {
        section: { include: { academicYear: { select: { label: true } } } },
      },
    })
    if (!schoolClass) throw new SchoolRecordNotFoundError()

    const teacher = await tx.teacher.findFirst({
      where: { id: teacherId, schoolId: schoolClass.schoolId },
      select: { id: true, schoolStatus: true },
    })
    if (!teacher) throw new SchoolRecordNotFoundError()
    if (teacher.schoolStatus !== 'APPROVED') throw new Error('Teacher must be approved')

    const subjectName = getSubjectLabel(schoolClass.subjectId)
    let teacherClassId = schoolClass.teacherClassId
    if (!teacherClassId) {
      const teacherClass = await tx.teacherClass.create({
        data: {
          teacherId,
          className: `${schoolClass.section.grade}-${schoolClass.section.label} ${subjectName}`,
          grade: schoolClass.section.grade,
          board: schoolClass.section.board,
          academicYear: schoolClass.section.academicYear.label,
        },
      })
      teacherClassId = teacherClass.id
      await tx.teacherClassSubject.create({
        data: { teacherId, classId: teacherClassId, subjectName },
      })
      const linked = await tx.schoolClass.updateMany({
        where: { id: schoolClass.id, schoolId },
        data: { teacherId, teacherClassId },
      })
      if (linked.count !== 1) throw new SchoolRecordNotFoundError()
    } else {
      await tx.teacherClass.update({
        where: { id: teacherClassId },
        data: { teacherId },
      })
      await tx.teacherClassSubject.updateMany({
        where: { classId: teacherClassId },
        data: { teacherId },
      })
      await tx.teacherAssignment.updateMany({
        where: { classId: teacherClassId },
        data: { teacherId },
      })
      const linked = await tx.schoolClass.updateMany({
        where: { id: schoolClass.id, schoolId },
        data: { teacherId },
      })
      if (linked.count !== 1) throw new SchoolRecordNotFoundError()
    }

    await syncClassEnrollmentsInTransaction(tx, schoolId, schoolClass.id)
  })
}

export async function syncClassEnrollments(schoolId: bigint, schoolClassId: bigint): Promise<void> {
  await prisma.$transaction((tx) => syncClassEnrollmentsInTransaction(tx, schoolId, schoolClassId))
}

export async function applyStudentToSection(
  schoolId: bigint,
  userId: string,
  sectionId: bigint | null,
  transaction?: Prisma.TransactionClient,
): Promise<void> {
  const apply = async (tx: Prisma.TransactionClient) => {
    const student = await tx.user.findFirst({
      where: { id: userId, schoolId, role: 'STUDENT' },
      select: { id: true, sectionId: true },
    })
    if (!student) throw new SchoolRecordNotFoundError()

    const oldClasses = student.sectionId
      ? await tx.schoolClass.findMany({
          where: { schoolId, sectionId: student.sectionId, teacherClassId: { not: null } },
          select: { teacherClassId: true },
        })
      : []
    const oldTeacherClassIds = oldClasses
      .map((item) => item.teacherClassId)
      .filter((id): id is bigint => id !== null)
    if (oldTeacherClassIds.length > 0) {
      await tx.classEnrollment.deleteMany({
        where: { childId: userId, classId: { in: oldTeacherClassIds } },
      })
    }

    if (!sectionId) {
      const updated = await tx.user.updateMany({
        where: { id: userId, schoolId, role: 'STUDENT' },
        data: { sectionId: null },
      })
      if (updated.count !== 1) throw new SchoolRecordNotFoundError()
      await tx.childSubject.deleteMany({ where: { childId: userId } })
      await invalidateStudentCache(userId)
      return
    }

    const section = await tx.schoolSection.findFirst({
      where: { id: sectionId, schoolId },
      select: { id: true, grade: true, board: true },
    })
    if (!section) throw new SchoolRecordNotFoundError()

    const subjects = await tx.schoolGradeSubject.findMany({
      where: { schoolId, grade: section.grade, board: section.board },
      select: { subjectId: true },
    })
    const updated = await tx.user.updateMany({
      where: { id: userId, schoolId, role: 'STUDENT' },
      data: { sectionId, grade: Number(section.grade), curriculum: toCurriculum(section.board) },
    })
    if (updated.count !== 1) throw new SchoolRecordNotFoundError()
    await tx.childSubject.deleteMany({ where: { childId: userId } })
    if (subjects.length > 0) {
      await tx.childSubject.createMany({
        data: subjects.map(({ subjectId }) => ({ childId: userId, subjectName: subjectId })),
        skipDuplicates: true,
      })
    }
    await syncStudentEnrollmentsInTransaction(tx, schoolId, section.id, userId)
    await invalidateStudentCache(userId)
  }

  if (transaction) {
    await apply(transaction)
    return
  }

  await prisma.$transaction(apply)
}

async function syncStudentEnrollmentsInTransaction(
  tx: Prisma.TransactionClient,
  schoolId: bigint,
  sectionId: bigint,
  userId: string,
): Promise<void> {
  const classes = await tx.schoolClass.findMany({
    where: { schoolId, sectionId, teacherClassId: { not: null } },
    select: { teacherClassId: true },
  })
  const classIds = classes.map(({ teacherClassId }) => teacherClassId).filter((id): id is bigint => id !== null)
  for (const classId of classIds) {
    await tx.$executeRaw(Prisma.sql`
      INSERT INTO public.class_enrollments (class_id, child_id)
      SELECT ${classId}, student.id
      FROM public."User" AS student
      WHERE student.id = ${userId}
        AND student.school_id = ${schoolId}
        AND student.section_id = ${sectionId}
        AND student.role = 'STUDENT'
        AND NOT EXISTS (
          SELECT 1 FROM public.class_enrollments AS enrollment
          WHERE enrollment.class_id = ${classId}
            AND enrollment.child_id = student.id
        )
    `)
  }
}

export async function removeStudentFromSchool(schoolId: bigint, userId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const student = await tx.user.findFirst({
      where: { id: userId, schoolId, role: 'STUDENT' },
      select: { id: true, sectionId: true },
    })
    if (!student) throw new SchoolRecordNotFoundError()

    if (student.sectionId) {
      const classes = await tx.schoolClass.findMany({
        where: { schoolId, sectionId: student.sectionId, teacherClassId: { not: null } },
        select: { teacherClassId: true },
      })
      const classIds = classes.map(({ teacherClassId }) => teacherClassId).filter((id): id is bigint => id !== null)
      if (classIds.length > 0) {
        await tx.classEnrollment.deleteMany({ where: { childId: userId, classId: { in: classIds } } })
      }
    }
    const updated = await tx.user.updateMany({
      where: { id: userId, schoolId, role: 'STUDENT' },
      data: { schoolId: null, sectionId: null, admissionNo: null },
    })
    if (updated.count !== 1) throw new SchoolRecordNotFoundError()
    await invalidateStudentCache(userId)
  })
}
