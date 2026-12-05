import { createHash, randomUUID } from 'node:crypto'
import 'dotenv/config'
import { SignJWT } from 'jose'
import { expect, test } from '@playwright/test'
import { prisma } from '@/lib/prismaClient'
import { normaliseAdmissionNo, schoolStudentEmail } from '@/lib/school-student-id'
import { applyStudentToSection, assignTeacher, generateClasses, removeStudentFromSchool } from '@/lib/school-sync'

test('school admission numbers and placeholder emails are normalized', () => {
  const admissionNo = normaliseAdmissionNo('  adm   001 ')
  expect(admissionNo).toBe('ADM 001')
  expect(schoolStudentEmail('42', admissionNo)).toBe('adm-001@school-42.students.invalid')
})

test('School A receives 404 for records owned by School B', async ({ context }) => {
  const databaseUrl = process.env.DATABASE_URL?.toLowerCase() ?? ''
  test.skip(
    process.env.SCHOOL_BATCH2_E2E !== '1' ||
      !process.env.DATABASE_URL ||
      databaseUrl.includes('veda_prod'),
    'Set SCHOOL_BATCH2_E2E=1 with a non-production test database to run tenant-isolation integration tests',
  )

  const secret = process.env.SCHOOL_AUTH_SECRET ?? 'development-only-school-auth-secret-change-me'
  if (secret.length < 32) throw new Error('SCHOOL_AUTH_SECRET must be at least 32 characters for this test')
  const nonce = randomUUID()
  const schoolCode = `B2T${randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`
  const baseUrl = process.env.TEST_BASE_URL ?? 'http://localhost:3000'
  let schoolAId: bigint | null = null
  let schoolBId: bigint | null = null
  let studentId: string | null = null
  let teacherId: bigint | null = null

  try {
    const schoolA = await prisma.school.create({
      data: { name: 'Batch 2 Tenant A', schoolCode, boards: 'CBSE', status: 'ACTIVE' },
      select: { id: true },
    })
    schoolAId = schoolA.id
    const adminA = await prisma.schoolAdmin.create({
      data: { schoolId: schoolA.id, name: 'Test Admin A', email: `b2-admin-a-${nonce}@example.invalid` },
      select: { id: true },
    })
    const schoolB = await prisma.school.create({
      data: { name: 'Batch 2 Tenant B', schoolCode: `${schoolCode}B`, boards: 'CBSE', status: 'ACTIVE' },
      select: { id: true },
    })
    schoolBId = schoolB.id
    const adminB = await prisma.schoolAdmin.create({
      data: { schoolId: schoolB.id, name: 'Test Admin B', email: `b2-admin-b-${nonce}@example.invalid` },
      select: { id: true },
    })
    const year = await prisma.academicYear.create({
      data: {
        schoolId: schoolB.id,
        label: `B2-${nonce.slice(0, 8)}`,
        startDate: new Date('2026-01-01T00:00:00.000Z'),
        endDate: new Date('2026-12-31T00:00:00.000Z'),
        status: 'ACTIVE',
      },
      select: { id: true },
    })
    const section = await prisma.schoolSection.create({
      data: { schoolId: schoolB.id, academicYearId: year.id, grade: '9', label: 'T', board: 'CBSE' },
      select: { id: true },
    })
    const teacher = await prisma.teacher.create({
      data: {
        name: 'Tenant B Teacher',
        email: `b2-teacher-${nonce}@example.invalid`,
        passwordHash: 'test-hash',
        schoolName: 'Batch 2 Tenant B',
        schoolId: schoolB.id,
        schoolStatus: 'APPROVED',
      },
      select: { id: true },
    })
    teacherId = teacher.id
    const student = await prisma.user.create({
      data: {
        email: `b2-student-${nonce}@example.invalid`,
        name: 'Tenant B Student',
        password: 'test-hash',
        role: 'STUDENT',
        schoolId: schoolB.id,
        sectionId: section.id,
        admissionNo: `B2-${nonce.slice(0, 8)}`,
        grade: 9,
        curriculum: 'CBSE',
      },
      select: { id: true },
    })
    studentId = student.id
    const schoolClass = await prisma.schoolClass.create({
      data: { schoolId: schoolB.id, sectionId: section.id, subjectId: 'math_secondary' },
      select: { id: true },
    })
    const invite = await prisma.schoolInvite.create({
      data: {
        schoolId: schoolB.id,
        role: 'STUDENT',
        tokenHash: createHash('sha256').update(nonce).digest('hex'),
        label: 'Tenant B invite',
        sectionId: section.id,
        expiresAt: new Date(Date.now() + 60_000),
        createdBy: adminB.id,
      },
      select: { id: true },
    })

    const token = await new SignJWT({ schoolId: schoolA.id.toString(), role: 'school_admin' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(adminA.id.toString())
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(secret))
    await context.addCookies([{
      name: 'sa-school-session',
      value: token,
      url: baseUrl,
      httpOnly: true,
      sameSite: 'Lax',
    }])

    const get = async (path: string) => context.request.get(new URL(path, baseUrl).toString())
    const post = async (path: string, data?: unknown) => context.request.post(new URL(path, baseUrl).toString(), { data })
    const patch = async (path: string, data: unknown) => context.request.patch(new URL(path, baseUrl).toString(), { data })
    const del = async (path: string) => context.request.delete(new URL(path, baseUrl).toString())

    const profile = await get(`/api/school/me?schoolId=${schoolB.id}`)
    expect(profile.status()).toBe(200)
    expect((await profile.json()).school.id).toBe(schoolA.id.toString())

    for (const idPath of [
      `/api/school/sections/${section.id}`,
      `/api/school/classes/${schoolClass.id}`,
      `/api/school/students/${student.id}`,
      `/api/school/teachers/${teacher.id}`,
      `/api/school/invites/${invite.id}`,
    ]) {
      expect((await get(idPath)).status(), `GET ${idPath}`).toBe(404)
    }
    expect((await del(`/api/school/sections/${section.id}`)).status()).toBe(404)
    expect((await patch(`/api/school/classes/${schoolClass.id}`, { teacherId: teacher.id.toString() })).status()).toBe(404)
    expect((await patch(`/api/school/students/${student.id}`, { name: 'Changed' })).status()).toBe(404)
    expect((await post(`/api/school/teachers/${teacher.id}/remove`)).status()).toBe(404)
    expect((await del(`/api/school/invites/${invite.id}`)).status()).toBe(404)
  } finally {
    await context.clearCookies()
    if (studentId) await prisma.user.deleteMany({ where: { id: studentId } })
    if (teacherId) await prisma.teacher.deleteMany({ where: { id: teacherId } })
    if (schoolBId) await prisma.school.deleteMany({ where: { id: schoolBId } })
    if (schoolAId) await prisma.school.deleteMany({ where: { id: schoolAId } })
  }
})

test('school structure sync is idempotent and moves student enrollments', async () => {
  const databaseUrl = process.env.DATABASE_URL?.toLowerCase() ?? ''
  test.skip(
    process.env.SCHOOL_BATCH2_E2E !== '1' ||
      !process.env.DATABASE_URL ||
      databaseUrl.includes('veda_prod'),
    'Set SCHOOL_BATCH2_E2E=1 with a non-production test database to run school-sync integration tests',
  )

  test.setTimeout(120_000)
  const nonce = randomUUID()
  const schoolCode = `B2S${randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`
  let schoolId: bigint | null = null
  let studentId: string | null = null
  let teacherId: bigint | null = null
  try {
    const school = await prisma.school.create({
      data: { name: 'Batch 2 Sync Test', schoolCode, boards: 'CBSE', status: 'ACTIVE' },
      select: { id: true },
    })
    schoolId = school.id
    const year = await prisma.academicYear.create({
      data: {
        schoolId: school.id,
        label: `SYNC-${nonce.slice(0, 8)}`,
        startDate: new Date('2026-01-01T00:00:00.000Z'),
        endDate: new Date('2026-12-31T00:00:00.000Z'),
        status: 'ACTIVE',
      },
      select: { id: true },
    })
    const firstSection = await prisma.schoolSection.create({
      data: { schoolId: school.id, academicYearId: year.id, grade: '9', label: 'A', board: 'CBSE' },
      select: { id: true },
    })
    const secondSection = await prisma.schoolSection.create({
      data: { schoolId: school.id, academicYearId: year.id, grade: '9', label: 'B', board: 'CBSE' },
      select: { id: true },
    })
    await prisma.schoolGradeSubject.create({
      data: { schoolId: school.id, grade: '9', board: 'CBSE', subjectId: 'math_secondary' },
    })
    const teacher = await prisma.teacher.create({
      data: {
        name: 'Sync Test Teacher',
        email: `b2-sync-teacher-${nonce}@example.invalid`,
        passwordHash: 'test-hash',
        schoolName: 'Batch 2 Sync Test',
        schoolId: school.id,
        schoolStatus: 'APPROVED',
      },
      select: { id: true },
    })
    teacherId = teacher.id
    const student = await prisma.user.create({
      data: {
        email: `b2-sync-student-${nonce}@example.invalid`,
        name: 'Sync Test Student',
        password: 'test-hash',
        role: 'STUDENT',
        schoolId: school.id,
        sectionId: firstSection.id,
        admissionNo: `SYNC-${nonce.slice(0, 8)}`,
        grade: 9,
        curriculum: 'CBSE',
      },
      select: { id: true },
    })
    studentId = student.id

    expect(await generateClasses(school.id, year.id, firstSection.id)).toBe(1)
    expect(await generateClasses(school.id, year.id, firstSection.id)).toBe(0)
    expect(await generateClasses(school.id, year.id, secondSection.id)).toBe(1)

    const firstClass = await prisma.schoolClass.findFirstOrThrow({
      where: { schoolId: school.id, sectionId: firstSection.id, subjectId: 'math_secondary' },
      select: { id: true },
    })
    const secondClass = await prisma.schoolClass.findFirstOrThrow({
      where: { schoolId: school.id, sectionId: secondSection.id, subjectId: 'math_secondary' },
      select: { id: true },
    })
    await assignTeacher(school.id, firstClass.id, teacher.id)
    await assignTeacher(school.id, secondClass.id, teacher.id)

    const firstLink = await prisma.schoolClass.findFirstOrThrow({
      where: { id: firstClass.id, schoolId: school.id },
      select: { teacherClassId: true },
    })
    const secondLink = await prisma.schoolClass.findFirstOrThrow({
      where: { id: secondClass.id, schoolId: school.id },
      select: { teacherClassId: true },
    })
    expect(firstLink.teacherClassId).not.toBeNull()
    expect(secondLink.teacherClassId).not.toBeNull()
    expect(await prisma.classEnrollment.count({ where: { classId: firstLink.teacherClassId!, childId: student.id } })).toBe(1)

    await applyStudentToSection(school.id, student.id, secondSection.id)
    expect(await prisma.classEnrollment.count({ where: { classId: firstLink.teacherClassId!, childId: student.id } })).toBe(0)
    expect(await prisma.classEnrollment.count({ where: { classId: secondLink.teacherClassId!, childId: student.id } })).toBe(1)
    const movedStudent = await prisma.user.findFirstOrThrow({
      where: { id: student.id, schoolId: school.id, role: 'STUDENT' },
      select: { sectionId: true, grade: true, curriculum: true, childSubjects: { select: { subjectName: true } } },
    })
    expect(movedStudent).toMatchObject({
      sectionId: secondSection.id,
      grade: 9,
      curriculum: 'CBSE',
      childSubjects: [{ subjectName: 'math_secondary' }],
    })

    await removeStudentFromSchool(school.id, student.id)
    const retainedStudent = await prisma.user.findUniqueOrThrow({
      where: { id: student.id },
      select: { schoolId: true, sectionId: true, admissionNo: true, name: true },
    })
    expect(retainedStudent).toMatchObject({ schoolId: null, sectionId: null, admissionNo: null, name: 'Sync Test Student' })
  } finally {
    if (studentId) await prisma.user.deleteMany({ where: { id: studentId } })
    if (teacherId) await prisma.teacher.deleteMany({ where: { id: teacherId } })
    if (schoolId) await prisma.school.deleteMany({ where: { id: schoolId } })
  }
})
