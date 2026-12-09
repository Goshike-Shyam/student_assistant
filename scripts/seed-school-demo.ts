import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { createHash } from 'node:crypto'
import { getAcademicYear, type Board } from '@/lib/academic-year'
import { prisma } from '@/lib/prismaClient'
import { schoolStudentEmail } from '@/lib/school-student-id'
import { applyStudentToSection } from '@/lib/school-sync'

const DEMO_ASSIGNMENT_PREFIX = 'Batch 5 Demo Assignment'
const DEMO_ADMISSION_PREFIX = 'ADM'

function stableId(value: string): string {
  const hex = createHash('sha256').update(value).digest('hex').slice(0, 32)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

async function main() {
  const args = process.argv.slice(2)
  const schoolIdArg = args.find((argument) => argument !== '--reset')
  const reset = args.includes('--reset')
  if (!schoolIdArg || !/^\d+$/.test(schoolIdArg)) {
    throw new Error('Usage: npx tsx scripts/seed-school-demo.ts <schoolId> [--reset]')
  }
  if (process.env.NODE_ENV === 'production' || process.env.DATABASE_URL?.toLowerCase().includes('veda_prod')) {
    throw new Error('Refusing to seed a production database')
  }

  const now = new Date()
  const demoJoinedAt = new Date(now.getTime() - 31 * 86_400_000)
  const schoolId = BigInt(schoolIdArg)
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true, name: true, boards: true },
  })
  if (!school) throw new Error(`School ${schoolIdArg} was not found`)

  const board = school.boards.split(',').map((value) => value.trim()).find(Boolean) ?? 'CBSE'
  let year = await prisma.academicYear.findFirst({
    where: { schoolId, status: 'ACTIVE' },
    select: { id: true, label: true },
  })
  if (!year) {
    const label = getAcademicYear(board as Board)
    const startYear = Number(label.slice(0, 4))
    year = await prisma.academicYear.create({
      data: {
        schoolId,
        label,
        startDate: new Date(Date.UTC(startYear, 0, 1)),
        endDate: new Date(Date.UTC(startYear + 1, 11, 31)),
        status: 'ACTIVE',
      },
      select: { id: true, label: true },
    })
  }

  const sectionByLabel = new Map<string, bigint>()
  for (const label of ['A', 'B']) {
    const section = await prisma.schoolSection.upsert({
      where: {
        academicYearId_grade_label: {
          academicYearId: year.id,
          grade: '9',
          label,
        },
      },
      update: {},
      create: {
        schoolId,
        academicYearId: year.id,
        grade: '9',
        label,
        board,
      },
      select: { id: true, schoolId: true },
    })
    if (section.schoolId !== schoolId) throw new Error(`Section 9-${label} belongs to another school`)
    sectionByLabel.set(label, section.id)
  }

  const passwordHash = await bcrypt.hash('Demo@12345', 12)
  for (let index = 1; index <= 6; index += 1) {
    const admissionNo = `ADM${String(index).padStart(3, '0')}`
    const email = schoolStudentEmail(schoolId, admissionNo)
    let student = await prisma.user.findUnique({
      where: { email },
      select: { id: true, role: true, schoolId: true, schoolJoinedAt: true },
    })
    if (student && (student.role !== 'STUDENT' || student.schoolId !== schoolId)) {
      throw new Error(`Generated demo email is already used by another account: ${email}`)
    }
    if (!student) {
      student = await prisma.user.findFirst({
        where: { schoolId, admissionNo, role: 'STUDENT' },
        select: { id: true, role: true, schoolId: true, schoolJoinedAt: true },
      })
    }
    if (!student) {
      student = await prisma.user.create({
        data: {
          email,
          name: `Demo Student ${index}`,
          password: passwordHash,
          role: 'STUDENT',
          subscriptionStatus: 'TRIAL',
          schoolId,
          schoolJoinedAt: demoJoinedAt,
          createdAt: demoJoinedAt,
          admissionNo,
          grade: 9,
        },
        select: { id: true, role: true, schoolId: true, schoolJoinedAt: true },
      })
    }
      if (!student.schoolJoinedAt || student.schoolJoinedAt > demoJoinedAt) {
        student = await prisma.user.update({
          where: { id: student.id },
          data: { schoolJoinedAt: demoJoinedAt },
          select: { id: true, role: true, schoolId: true, schoolJoinedAt: true },
        })
      }
    const sectionId = sectionByLabel.get(index <= 3 ? 'A' : 'B')
    if (!sectionId) throw new Error('Demo section was not created')
    await applyStudentToSection(schoolId, student.id, sectionId)
      demoStudents.push({ id: student.id, index })
  }

  const demoTeacherEmail = `batch5-demo-${schoolId}@example.invalid`
  const demoTeacher = await prisma.teacher.upsert({
      where: { email: demoTeacherEmail },
      create: {
        name: 'Batch 5 Demo Teacher',
        email: demoTeacherEmail,
        passwordHash: passwordHash,
        schoolName: school.name,
        schoolId,
        schoolStatus: 'APPROVED',
        emailVerified: true,
      },
      update: { schoolId, schoolStatus: 'APPROVED', schoolName: school.name },
      select: { id: true },
  })

  const demoClasses: Array<{ id: bigint; sectionId: bigint; label: string }> = []
  for (const [label, sectionId] of sectionByLabel.entries()) {
      const className = `Batch 5 Demo 9-${label}`
      let teacherClass = await prisma.teacherClass.findFirst({
        where: { teacherId: demoTeacher.id, className },
        select: { id: true },
      })
      if (!teacherClass) {
        teacherClass = await prisma.teacherClass.create({
          data: { teacherId: demoTeacher.id, className, grade: '9', board, academicYear: year.label },
          select: { id: true },
        })
      }
      const schoolClass = await prisma.schoolClass.upsert({
        where: { sectionId_subjectId: { sectionId, subjectId: 'DEMO-MATH' } },
        create: {
          schoolId,
          sectionId,
          subjectId: 'DEMO-MATH',
          teacherId: demoTeacher.id,
          teacherClassId: teacherClass.id,
        },
        update: { teacherId: demoTeacher.id, teacherClassId: teacherClass.id },
        select: { id: true },
      })
      if (!schoolClass.id) throw new Error(`Could not create demo class 9-${label}`)
      demoClasses.push({ id: teacherClass.id, sectionId, label })
  }

  for (const student of demoStudents) {
      const sectionId = sectionByLabel.get(student.index <= 3 ? 'A' : 'B')
      if (!sectionId) throw new Error('Demo section was not created')
      await applyStudentToSection(schoolId, student.id, sectionId)
  }

  const demoAssignments: bigint[] = []
  for (const demoClass of demoClasses) {
      for (let slot = 0; slot < 4; slot += 1) {
        const topic = `${DEMO_ASSIGNMENT_PREFIX} ${slot + 1}`
        const createdAt = new Date(now)
        createdAt.setUTCDate(createdAt.getUTCDate() - (29 - slot * 7))
        createdAt.setUTCHours(12, 0, 0, 0)
        const dueDate = new Date(createdAt)
        dueDate.setUTCDate(dueDate.getUTCDate() + (slot === 0 ? 2 : 21))
        const existing = await prisma.teacherAssignment.findFirst({
          where: { classId: demoClass.id, topic },
          select: { id: true },
        })
        const assignment = existing
          ? await prisma.teacherAssignment.update({
              where: { id: existing.id },
              data: { createdAt, dueDate, isPublished: true },
              select: { id: true },
            })
          : await prisma.teacherAssignment.create({
              data: {
                teacherId: demoTeacher.id,
                classId: demoClass.id,
                subject: 'Mathematics',
                topic,
                complexity: 'Mixed',
                questionsJson: [{ question: 'Demo question', marks: 10 }],
                totalMarks: 10,
                dueDate,
                isPublished: true,
                createdAt,
              },
              select: { id: true },
            })
        demoAssignments.push(assignment.id)
      }
  }

  const demoStudentIds = demoStudents.map((student) => student.id)
  if (reset) {
      await prisma.$transaction(async (tx) => {
        await tx.teacherAssignmentSubmission.deleteMany({
          where: { childId: { in: demoStudentIds }, teacherAssignmentId: { in: demoAssignments } },
        })
        await tx.searchQuery.deleteMany({ where: { studentId: { in: demoStudentIds } } })
        await tx.practiceAttempt.deleteMany({ where: { childId: { in: demoStudentIds } } })
        await tx.practiceTest.deleteMany({ where: { childId: { in: demoStudentIds } } })
        await tx.generatedAssignment.deleteMany({ where: { childId: { in: demoStudentIds } } })
        await tx.studentSession.deleteMany({ where: { childId: { in: demoStudentIds } } })
      })
  }

  const gradeSubjects = await prisma.schoolGradeSubject.findMany({
      where: { schoolId, grade: '9', board },
      select: { subjectId: true },
      orderBy: { subjectId: 'asc' },
  })
  const subjects = gradeSubjects.length ? gradeSubjects.map((subject) => subject.subjectId) : ['Mathematics']
  const statuses = ['NOT_STARTED', 'SUBMITTED', 'REVIEWED', 'RELEASED'] as const

  for (const student of demoStudents) {
      for (let daysAgo = 29; daysAgo >= 0; daysAgo -= 1) {
        const occurredAt = new Date(now)
        occurredAt.setUTCDate(occurredAt.getUTCDate() - daysAgo)
        if (daysAgo === 0) {
          occurredAt.setUTCHours(0, 0, 0, 0)
        } else {
          occurredAt.setUTCHours(12, 0, 0, 0)
        }
        const subject = subjects[(student.index + daysAgo) % subjects.length]
        const flagged = (student.index === 1 && daysAgo === 4) || (student.index === 4 && daysAgo === 12)
        const queryId = stableId(`b5-search:${schoolId}:${student.id}:${daysAgo}`)
        await prisma.searchQuery.upsert({
          where: { id: queryId },
          create: {
            id: queryId,
            studentId: student.id,
            query: flagged
              ? 'I am worried about someone. How can I talk to a trusted adult?'
              : `Demo research question ${daysAgo + 1} for ${subject}.`,
            subject,
            isFlagged: flagged,
            flagReason: flagged ? 'Contains explicit keyword: "demo safety review"' : null,
            createdAt: occurredAt,
          },
          update: {
            subject,
            isFlagged: flagged,
            flagReason: flagged ? 'Contains explicit keyword: "demo safety review"' : null,
            createdAt: occurredAt,
          },
        })

        const testId = stableId(`b5-practice-test:${schoolId}:${student.id}:${daysAgo}`)
        await prisma.practiceTest.upsert({
          where: { id: testId },
          create: {
            id: testId,
            childId: student.id,
            subject,
            topic: `Demo topic ${daysAgo + 1}`,
            complexity: 'Mixed',
            questionsJson: '[]',
            totalMarks: 10,
            durationMins: 15,
            createdAt: occurredAt,
          },
          update: { subject, createdAt: occurredAt },
        })
        const marksAwarded = (student.index * 3 + daysAgo) % 11
        const attemptId = stableId(`b5-practice-attempt:${schoolId}:${student.id}:${daysAgo}`)
        await prisma.practiceAttempt.upsert({
          where: { id: attemptId },
          create: {
            id: attemptId,
            practiceTestId: testId,
            childId: student.id,
            answersJson: '[]',
            score: marksAwarded * 10,
            marksAwarded,
            marksPossible: 10,
            timeTakenSecs: 240 + student.index * 20,
            completedAt: occurredAt,
            createdAt: occurredAt,
          },
          update: {
            practiceTestId: testId,
            score: marksAwarded * 10,
            marksAwarded,
            marksPossible: 10,
            completedAt: occurredAt,
            createdAt: occurredAt,
          },
        })

        if (daysAgo % 5 === 0) {
          const assignmentId = stableId(`b5-generated-assignment:${schoolId}:${student.id}:${daysAgo}`)
          const totalMarks = 20
          await prisma.generatedAssignment.upsert({
            where: { id: assignmentId },
            create: {
              id: assignmentId,
              childId: student.id,
              subject,
              topic: `Demo self-assignment ${daysAgo}`,
              title: `Demo assignment ${daysAgo}`,
              instructions: 'Seeded report example.',
              board,
              grade: 9,
              complexity: 'Mixed',
              questionsJson: '[]',
              submittedAnswersJson: '[]',
              score: (student.index * 3 + daysAgo) % (totalMarks + 1),
              totalMarks,
              estimatedMinutes: 15,
              submittedAt: occurredAt,
              createdAt: occurredAt,
            },
            update: {
              score: (student.index * 3 + daysAgo) % (totalMarks + 1),
              submittedAt: occurredAt,
              createdAt: occurredAt,
            },
          })
        }

        const existingSession = await prisma.studentSession.findFirst({
          where: { childId: student.id, startedAt: occurredAt },
          select: { id: true },
        })
        if (existingSession) {
          await prisma.studentSession.update({
            where: { id: existingSession.id },
            data: { durationSecs: 300 + student.index * 60, pageViews: 4 + student.index },
          })
        } else {
          await prisma.studentSession.create({
            data: {
              childId: student.id,
              startedAt: occurredAt,
              durationSecs: 300 + student.index * 60,
              pageViews: 4 + student.index,
            },
          })
        }
      }
  }

  for (let assignmentIndex = 0; assignmentIndex < demoAssignments.length; assignmentIndex += 1) {
      const assignmentId = demoAssignments[assignmentIndex]
      for (const student of demoStudents) {
        const status = statuses[(student.index + assignmentIndex) % statuses.length]
        const dueDate = new Date(now)
        dueDate.setUTCDate(dueDate.getUTCDate() - (assignmentIndex < 2 ? 3 : -7))
        const submittedAt = status === 'NOT_STARTED' ? null : new Date(dueDate.getTime() - 86_400_000)
        const reviewedAt = status === 'REVIEWED' || status === 'RELEASED'
          ? new Date((submittedAt ?? dueDate).getTime() + 3_600_000)
          : null
        await prisma.teacherAssignmentSubmission.upsert({
          where: { uq_submission: { teacherAssignmentId: assignmentId, childId: student.id } },
          create: {
            teacherAssignmentId: assignmentId,
            childId: student.id,
            status,
            score: status === 'NOT_STARTED' ? null : (student.index * 3 + assignmentIndex * 2) % 11,
            submittedAt,
            teacherReviewedAt: reviewedAt,
            teacherReleasedAt: status === 'RELEASED' ? reviewedAt : null,
            createdAt: dueDate,
          },
          update: {
            status,
            score: status === 'NOT_STARTED' ? null : (student.index * 3 + assignmentIndex * 2) % 11,
            submittedAt,
            teacherReviewedAt: reviewedAt,
            teacherReleasedAt: status === 'RELEASED' ? reviewedAt : null,
            createdAt: dueDate,
          },
        })
      }
  }

  console.log(`Demo school reports are ready for school ${schoolIdArg}${reset ? ' (reset)' : ''}.`)
}

const demoStudents: Array<{ id: string; index: number }> = []

main()
  .catch((error: unknown) => {
    console.error('[seed-school-demo] Failed:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
