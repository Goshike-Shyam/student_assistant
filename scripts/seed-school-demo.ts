import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { getAcademicYear, type Board } from '@/lib/academic-year'
import { prisma } from '@/lib/prismaClient'
import { schoolStudentEmail } from '@/lib/school-student-id'
import { applyStudentToSection } from '@/lib/school-sync'

async function main() {
  const schoolIdArg = process.argv[2]
  if (!schoolIdArg || !/^\d+$/.test(schoolIdArg)) {
    throw new Error('Usage: npx tsx scripts/seed-school-demo.ts <schoolId>')
  }
  if (process.env.NODE_ENV === 'production' || process.env.DATABASE_URL?.toLowerCase().includes('veda_prod')) {
    throw new Error('Refusing to seed a production database')
  }

  const schoolId = BigInt(schoolIdArg)
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true, boards: true },
  })
  if (!school) throw new Error(`School ${schoolIdArg} was not found`)

  const board = school.boards.split(',').map((value) => value.trim()).find(Boolean) ?? 'CBSE'
  let year = await prisma.academicYear.findFirst({
    where: { schoolId, status: 'ACTIVE' },
    select: { id: true },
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
      select: { id: true },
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
      select: { id: true, role: true, schoolId: true },
    })
    if (student && (student.role !== 'STUDENT' || student.schoolId !== schoolId)) {
      throw new Error(`Generated demo email is already used by another account: ${email}`)
    }
    if (!student) {
      student = await prisma.user.findFirst({
        where: { schoolId, admissionNo, role: 'STUDENT' },
        select: { id: true, role: true, schoolId: true },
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
          admissionNo,
          grade: 9,
        },
        select: { id: true, role: true, schoolId: true },
      })
    }
    const sectionId = sectionByLabel.get(index <= 3 ? 'A' : 'B')
    if (!sectionId) throw new Error('Demo section was not created')
    await applyStudentToSection(schoolId, student.id, sectionId)
  }

  console.log('Demo school sections and students are ready.')
}

main()
  .catch((error: unknown) => {
    console.error('[seed-school-demo] Failed:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
