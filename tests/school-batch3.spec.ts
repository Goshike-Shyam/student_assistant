import { createHash, randomUUID } from 'node:crypto'
import 'dotenv/config'
import { SignJWT } from 'jose'
import bcrypt from 'bcryptjs'
import { expect, test, type BrowserContext } from '@playwright/test'
import { prisma } from '@/lib/prismaClient'
import { assignTeacher } from '@/lib/school-sync'

interface Fixture {
  schoolId: bigint
  schoolCode: string
  schoolName: string
  sectionId: bigint
  schoolClassId: bigint
  adminId: bigint
  teacherId: bigint
  teacherEmail: string
}

function requireBatch3Database() {
  const databaseUrl = process.env.DATABASE_URL?.toLowerCase() ?? ''
  test.skip(
    process.env.SCHOOL_BATCH3_E2E !== '1' ||
      !process.env.DATABASE_URL ||
      databaseUrl.includes('veda_prod'),
    'Set SCHOOL_BATCH3_E2E=1 with a non-production test database to run Batch 3 integration tests',
  )
}

async function createFixture(maxStudents = 20): Promise<Fixture> {
  const nonce = randomUUID()
  const schoolCode = `B3${nonce.replace(/-/g, '').slice(0, 8).toUpperCase()}`
  const schoolName = `Batch 3 ${nonce.slice(0, 8)}`
  const school = await prisma.school.create({
    data: { name: schoolName, schoolCode, boards: 'CBSE', status: 'ACTIVE' },
    select: { id: true },
  })
  await prisma.schoolLicence.create({
    data: {
      schoolId: school.id,
      plan: 'STANDARD',
      maxStudents,
      startsAt: new Date(Date.now() - 60_000),
      endsAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
    },
  })
  const year = await prisma.academicYear.create({
    data: {
      schoolId: school.id,
      label: `B3-${nonce.slice(0, 8)}`,
      startDate: new Date('2025-01-01T00:00:00.000Z'),
      endDate: new Date('2027-01-01T00:00:00.000Z'),
      status: 'ACTIVE',
    },
    select: { id: true },
  })
  const section = await prisma.schoolSection.create({
    data: { schoolId: school.id, academicYearId: year.id, grade: '9', label: 'A', board: 'CBSE' },
    select: { id: true },
  })
  await prisma.schoolGradeSubject.create({
    data: { schoolId: school.id, grade: '9', board: 'CBSE', subjectId: 'math_secondary' },
  })
  const teacherEmail = `b3-teacher-${nonce}@example.invalid`
  const teacher = await prisma.teacher.create({
    data: {
      name: 'Batch 3 Fixture Teacher',
      email: teacherEmail,
      passwordHash: await bcrypt.hash('FixtureTeacher9', 12),
      schoolName,
      schoolId: school.id,
      schoolStatus: 'APPROVED',
      emailVerified: true,
    },
    select: { id: true },
  })
  const schoolClass = await prisma.schoolClass.create({
    data: { schoolId: school.id, sectionId: section.id, subjectId: 'math_secondary' },
    select: { id: true },
  })
  await assignTeacher(school.id, schoolClass.id, teacher.id)
  const admin = await prisma.schoolAdmin.create({
    data: {
      schoolId: school.id,
      name: 'Batch 3 Fixture Admin',
      email: `b3-admin-${nonce}@example.invalid`,
    },
    select: { id: true },
  })
  return {
    schoolId: school.id,
    schoolCode,
    schoolName,
    sectionId: section.id,
    schoolClassId: schoolClass.id,
    adminId: admin.id,
    teacherId: teacher.id,
    teacherEmail,
  }
}

async function cleanFixture(fixture: Fixture) {
  await prisma.user.deleteMany({ where: { schoolId: fixture.schoolId } })
  await prisma.teacher.deleteMany({ where: { schoolId: fixture.schoolId } })
  await prisma.school.deleteMany({ where: { id: fixture.schoolId } })
}

function apiUrl(path: string) {
  return new URL(path, process.env.TEST_BASE_URL ?? 'http://localhost:3000').toString()
}

async function createInvite(fixture: Fixture, options: {
  role?: 'STUDENT' | 'TEACHER'
  sectionId?: bigint | null
  expiresAt?: Date
  maxUses?: number | null
  useCount?: number
  revokedAt?: Date | null
} = {}) {
  const token = randomUUID()
  await prisma.schoolInvite.create({
    data: {
      schoolId: fixture.schoolId,
      role: options.role ?? 'STUDENT',
      tokenHash: createHash('sha256').update(token).digest('hex'),
      label: 'Batch 3 test invite',
      sectionId: options.sectionId ?? null,
      expiresAt: options.expiresAt ?? new Date(Date.now() + 60 * 60 * 1000),
      maxUses: options.maxUses ?? null,
      useCount: options.useCount ?? 0,
      revokedAt: options.revokedAt ?? null,
      createdBy: fixture.adminId,
    },
  })
  return token
}

async function addSchoolAdminCookie(context: BrowserContext, fixture: Fixture) {
  const secret = process.env.SCHOOL_AUTH_SECRET ?? 'development-only-school-auth-secret-change-me'
  const token = await new SignJWT({ schoolId: fixture.schoolId.toString(), role: 'school_admin' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(fixture.adminId.toString())
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(secret))
  await context.addCookies([{
    name: 'sa-school-session',
    value: token,
    url: process.env.TEST_BASE_URL ?? 'http://localhost:3000',
    httpOnly: true,
    sameSite: 'Lax',
  }])
}

test('school join info hides unavailable targets and code joining obeys its switch', async ({ context, page }) => {
  requireBatch3Database()
  test.setTimeout(120_000)
  const fixture = await createFixture()
  try {
    const activeToken = await createInvite(fixture, { sectionId: fixture.sectionId, maxUses: 1 })
    const expiredToken = await createInvite(fixture, { expiresAt: new Date(Date.now() - 60_000) })
    const revokedToken = await createInvite(fixture, { revokedAt: new Date() })
    const exhaustedToken = await createInvite(fixture, { maxUses: 1, useCount: 1 })
    const suspendedToken = await createInvite(fixture)
    const infoUrl = (query: string) => apiUrl(`/api/join/info?${query}`)

    const validInfo = await context.request.get(infoUrl(`token=${activeToken}`))
    expect(await validInfo.json()).toMatchObject({
      valid: true,
      role: 'STUDENT',
      school: { name: fixture.schoolName },
      section: { grade: '9', label: 'A' },
    })
    for (const token of [expiredToken, revokedToken, exhaustedToken, 'unknown-token']) {
      const response = await context.request.get(infoUrl(`token=${token}`))
      expect(await response.json()).toEqual({ valid: false })
    }
    await prisma.school.update({ where: { id: fixture.schoolId }, data: { status: 'SUSPENDED' } })
    expect(await (await context.request.get(infoUrl(`token=${suspendedToken}`))).json()).toEqual({ valid: false })
    await prisma.school.update({ where: { id: fixture.schoolId }, data: { status: 'ACTIVE' } })

    const codeQuery = `code=${fixture.schoolCode}&role=STUDENT`
    expect(await (await context.request.get(infoUrl(codeQuery))).json()).toEqual({ valid: false })
    await prisma.school.update({
      where: { id: fixture.schoolId },
      data: { openStudentJoin: true },
    })
    const enabledInfo = await context.request.get(infoUrl(codeQuery))
    expect(await enabledInfo.json()).toMatchObject({
      valid: true,
      role: 'STUDENT',
      sections: [{ id: fixture.sectionId.toString(), grade: '9', label: 'A' }],
    })

    await page.goto('/join/unknown-token')
    await expect(page.getByRole('alert')).toHaveText('This link or code is invalid or has expired. Please ask your school for a new one.')
    await page.goto('/join')
    await page.getByLabel('School code').fill(fixture.schoolCode)
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page).toHaveURL(/\/join\/start\?/)
    await expect(page.getByRole('heading', { name: fixture.schoolName })).toBeVisible()
    await page.getByLabel('Name', { exact: true }).fill('Batch 3 Student')
    await page.getByLabel('Admission / roll number').fill('B3-001')
    await page.getByLabel('Section').selectOption(fixture.sectionId.toString())
    await page.getByLabel('Password', { exact: true }).fill('JoinStudent123')
    await page.getByLabel('Confirm password').fill('JoinStudent123')
    await page.getByLabel(/My school has agreed/).check()
    await page.getByRole('button', { name: 'Create student account' }).click()
    await expect(page).toHaveURL(new RegExp(`/login\\?school=${fixture.schoolCode}&joined=1`))
    await expect(page.getByRole('status')).toContainText('Your account has been created')

    const wrongCode = await context.request.post(apiUrl('/api/auth/signin'), {
      data: { mode: 'school', schoolCode: `${fixture.schoolCode}X`, admissionNo: 'B3-001', password: 'JoinStudent123' },
    })
    const wrongPassword = await context.request.post(apiUrl('/api/auth/signin'), {
      data: { mode: 'school', schoolCode: fixture.schoolCode, admissionNo: 'B3-001', password: 'WrongPassword9' },
    })
    const wrongAdmission = await context.request.post(apiUrl('/api/auth/signin'), {
      data: { mode: 'school', schoolCode: fixture.schoolCode, admissionNo: 'WRONG-1', password: 'WrongPassword9' },
    })
    expect(wrongCode.status()).toBe(401)
    expect(wrongPassword.status()).toBe(401)
    expect(wrongAdmission.status()).toBe(401)
    const expectedSchoolLoginError = { error: 'Invalid school code, admission number or password.' }
    expect(await wrongCode.json()).toEqual(expectedSchoolLoginError)
    expect(await wrongPassword.json()).toEqual(expectedSchoolLoginError)
    expect(await wrongAdmission.json()).toEqual(expectedSchoolLoginError)

    await page.locator('input[name="signin-mode"][value="school"]').check()
    await expect(page.locator('#signin-school-code')).toHaveValue(fixture.schoolCode)
    await page.locator('#signin-admission-no').fill('B3-001')
    await page.locator('#signin-password').fill('JoinStudent123')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page).toHaveURL(/\/dashboard$/)

    const student = await prisma.user.findFirstOrThrow({
      where: { schoolId: fixture.schoolId, admissionNo: 'B3-001', role: 'STUDENT' },
      select: {
        id: true,
        email: true,
        sectionId: true,
        grade: true,
        curriculum: true,
        trialEndsAt: true,
        mustChangePassword: true,
        childSubjects: { select: { subjectName: true } },
      },
    })
    expect(student.email).toMatch(/\.students\.invalid$/)
    expect(student).toMatchObject({
      sectionId: fixture.sectionId,
      grade: 9,
      curriculum: 'CBSE',
      mustChangePassword: false,
      childSubjects: [{ subjectName: 'math_secondary' }],
    })
    expect(student.trialEndsAt?.getTime()).toBeLessThanOrEqual(Date.now())
    const teacherClass = await prisma.schoolClass.findFirstOrThrow({
      where: { id: fixture.schoolClassId },
      select: { teacherClassId: true },
    })
    expect(await prisma.classEnrollment.count({
      where: { classId: teacherClass.teacherClassId!, childId: student.id },
    })).toBe(1)
    const duplicateAdmission = await context.request.post(apiUrl('/api/join/student'), {
      data: {
        schoolCode: fixture.schoolCode,
        name: 'Duplicate Student',
        admissionNo: 'B3-001',
        password: 'JoinStudent123',
        sectionId: fixture.sectionId.toString(),
        noticeAccepted: true,
      },
    })
    expect(duplicateAdmission.status()).toBe(409)
    expect(await duplicateAdmission.json()).toMatchObject({ code: 'ADMISSION_TAKEN' })

    await prisma.user.update({ where: { id: student.id }, data: { mustChangePassword: true } })
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/change-password$/)
    await page.getByLabel('Current password').fill('JoinStudent123')
    await page.getByLabel('New password').fill('ChangedPassword9')
    await page.getByLabel('Confirm new password').fill('ChangedPassword9')
    await page.getByRole('button', { name: 'Update password' }).click()
    await expect(page).toHaveURL(/\/dashboard$/)
    expect((await prisma.user.findUniqueOrThrow({
      where: { id: student.id },
      select: { mustChangePassword: true },
    })).mustChangePassword).toBe(false)
  } finally {
    await context.clearCookies()
    await cleanFixture(fixture)
  }
})

test('seat and single-use invite locks allow only one concurrent student join', async ({ context }) => {
  requireBatch3Database()
  test.setTimeout(120_000)
  const seatFixture = await createFixture(1)
  const inviteFixture = await createFixture(10)
  try {
    await prisma.school.update({
      where: { id: seatFixture.schoolId },
      data: { openStudentJoin: true },
    })
    const seatJoin = (admissionNo: string) => context.request.post(apiUrl('/api/join/student'), {
      data: {
        schoolCode: seatFixture.schoolCode,
        name: 'Seat Race Student',
        admissionNo,
        password: 'SeatStudent123',
        sectionId: seatFixture.sectionId.toString(),
        noticeAccepted: true,
      },
    })
    const seatResults = await Promise.all([seatJoin('SEAT-A'), seatJoin('SEAT-B')])
    expect(seatResults.filter((response) => response.status() === 201)).toHaveLength(1)
    const seatFailure = seatResults.find((response) => response.status() !== 201)
    expect(seatFailure?.status()).toBe(409)
    expect(await seatFailure?.json()).toMatchObject({ code: 'SEAT_LIMIT' })

    const token = await createInvite(inviteFixture, { sectionId: inviteFixture.sectionId, maxUses: 1 })
    const inviteJoin = (admissionNo: string) => context.request.post(apiUrl('/api/join/student'), {
      data: {
        token,
        name: 'Invite Race Student',
        admissionNo,
        password: 'InviteStudent123',
        noticeAccepted: true,
      },
    })
    const inviteResults = await Promise.all([inviteJoin('INVITE-A'), inviteJoin('INVITE-B')])
    expect(inviteResults.filter((response) => response.status() === 201)).toHaveLength(1)
    expect(inviteResults.filter((response) => response.status() !== 201)).toHaveLength(1)
  } finally {
    await context.clearCookies()
    await cleanFixture(seatFixture)
    await cleanFixture(inviteFixture)
  }
})

test('teacher join creates a pending request, approval unlocks school classes, and reset is class-scoped', async ({ context, page }) => {
  requireBatch3Database()
  test.skip(
    !process.env.TEACHER_SESSION_SECRET ||
      !(process.env.STUDENT_SESSION_SECRET || process.env.NEXTAUTH_SECRET),
    'Set teacher and student session secrets to run the authenticated reset flow',
  )
  test.setTimeout(120_000)
  const fixture = await createFixture()
  let otherFixture: Fixture | null = null
  try {
    await prisma.school.update({
      where: { id: fixture.schoolId },
      data: { openTeacherJoin: true },
    })
    const token = await createInvite(fixture, { role: 'TEACHER' })
    const joinedEmail = `b3-joined-${randomUUID()}@example.invalid`
    const join = await context.request.post(apiUrl('/api/join/teacher'), {
      data: {
        token,
        name: 'Joined Teacher',
        email: joinedEmail,
        password: 'JoinedTeacher123!',
      },
    })
    expect(join.status()).toBe(201)
    const joinedTeacher = await prisma.teacher.findUniqueOrThrow({
      where: { email: joinedEmail },
      select: { id: true, schoolId: true, schoolStatus: true, emailVerified: true },
    })
    expect(joinedTeacher).toMatchObject({
      schoolId: fixture.schoolId,
      schoolStatus: 'PENDING',
      emailVerified: false,
    })
    expect(await prisma.joinRequest.count({
      where: { schoolId: fixture.schoolId, teacherId: joinedTeacher.id, status: 'PENDING' },
    })).toBe(1)

    const existingEmail = await context.request.post(apiUrl('/api/join/teacher'), {
      data: { schoolCode: fixture.schoolCode, name: 'Existing Teacher', email: fixture.teacherEmail, password: 'JoinedTeacher123!' },
    })
    expect(existingEmail.status()).toBe(409)
    const duplicateRequest = await context.request.post(apiUrl('/api/join/teacher'), {
      data: { token, name: 'Joined Teacher', email: joinedEmail, password: 'JoinedTeacher123!' },
    })
    expect(duplicateRequest.status()).toBe(409)

    await prisma.teacher.update({ where: { id: joinedTeacher.id }, data: { emailVerified: true } })
    const teacherLogin = await context.request.post(apiUrl('/api/teacher/auth/login'), {
      data: { email: joinedEmail, password: 'JoinedTeacher123!' },
    })
    expect(teacherLogin.ok()).toBeTruthy()
    await page.goto('/teacher/dashboard')
    await expect(page.getByRole('heading', { name: `Your request to join ${fixture.schoolName} is awaiting approval` })).toBeVisible()

    await addSchoolAdminCookie(context, fixture)
    const approval = await context.request.post(apiUrl(`/api/school/teachers/${joinedTeacher.id}/decision`), {
      data: { decision: 'approve' },
    })
    expect(approval.ok()).toBeTruthy()
    await assignTeacher(fixture.schoolId, fixture.schoolClassId, joinedTeacher.id)
    await page.goto('/teacher/classes')
    await expect(page.getByRole('heading', { name: 'My Classes' })).toBeVisible()
    await expect(page.getByRole('heading', { name: /9-A Mathematics/ })).toBeVisible()

    const student = await prisma.user.create({
      data: {
        name: 'Reset Target',
        email: `b3-reset-${randomUUID()}@example.invalid`,
        password: await bcrypt.hash('StudentPassword9', 12),
        role: 'STUDENT',
        schoolId: fixture.schoolId,
        admissionNo: 'RESET-1',
        sectionId: fixture.sectionId,
        grade: 9,
        curriculum: 'CBSE',
      },
      select: { id: true },
    })
    await prisma.classEnrollment.create({
      data: { classId: (await prisma.schoolClass.findUniqueOrThrow({
        where: { id: fixture.schoolClassId },
        select: { teacherClassId: true },
      })).teacherClassId!, childId: student.id },
    })

    const adminReset = await context.request.post(apiUrl(`/api/school/students/${student.id}/reset-password`))
    expect(adminReset.ok()).toBeTruthy()
    const adminResetBody = await adminReset.json() as { temporaryPassword: string }
    expect(adminResetBody.temporaryPassword).toHaveLength(8)
    const adminResetLogin = await context.request.post(apiUrl('/api/auth/signin'), {
      data: { mode: 'school', schoolCode: fixture.schoolCode, admissionNo: 'RESET-1', password: adminResetBody.temporaryPassword },
    })
    expect(adminResetLogin.ok()).toBeTruthy()
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/change-password$/)
    await page.getByLabel('Current password').fill(adminResetBody.temporaryPassword)
    await page.getByLabel('New password').fill('AdminChangedPassword9')
    await page.getByLabel('Confirm new password').fill('AdminChangedPassword9')
    await page.getByRole('button', { name: 'Update password' }).click()
    await expect(page).toHaveURL(/\/dashboard$/)

    const reset = await context.request.post(apiUrl(`/api/teacher/students/${student.id}/reset-password`))
    expect(reset.ok()).toBeTruthy()
    const resetBody = await reset.json() as { temporaryPassword: string }
    expect(resetBody.temporaryPassword).toHaveLength(8)
    expect((await prisma.user.findUniqueOrThrow({
      where: { id: student.id },
      select: { mustChangePassword: true },
    })).mustChangePassword).toBe(true)
    const teacherResetLogin = await context.request.post(apiUrl('/api/auth/signin'), {
      data: { mode: 'school', schoolCode: fixture.schoolCode, admissionNo: 'RESET-1', password: resetBody.temporaryPassword },
    })
    expect(teacherResetLogin.ok()).toBeTruthy()
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/change-password$/)
    await page.getByLabel('Current password').fill(resetBody.temporaryPassword)
    await page.getByLabel('New password').fill('TeacherChangedPassword9')
    await page.getByLabel('Confirm new password').fill('TeacherChangedPassword9')
    await page.getByRole('button', { name: 'Update password' }).click()
    await expect(page).toHaveURL(/\/dashboard$/)

    const outsideClassStudent = await prisma.user.create({
      data: {
        name: 'Outside Class',
        email: `b3-outside-${randomUUID()}@example.invalid`,
        password: await bcrypt.hash('StudentPassword9', 12),
        role: 'STUDENT',
        schoolId: fixture.schoolId,
        admissionNo: 'OUTSIDE-1',
        grade: 9,
        curriculum: 'CBSE',
      },
      select: { id: true },
    })
    const forbiddenReset = await context.request.post(apiUrl(`/api/teacher/students/${outsideClassStudent.id}/reset-password`))
    expect(forbiddenReset.status()).toBe(404)

    otherFixture = await createFixture()
    await prisma.school.update({
      where: { id: otherFixture.schoolId },
      data: { openStudentJoin: true },
    })
    const sameAdmissionInOtherSchool = await context.request.post(apiUrl('/api/join/student'), {
      data: {
        schoolCode: otherFixture.schoolCode,
        name: 'Same Admission Different School',
        admissionNo: 'RESET-1',
        password: 'OtherSchool123',
        sectionId: otherFixture.sectionId.toString(),
        noticeAccepted: true,
      },
    })
    expect(sameAdmissionInOtherSchool.status()).toBe(201)
    const otherSchoolStudent = await prisma.user.create({
      data: {
        name: 'Other School Student',
        email: `b3-other-${randomUUID()}@example.invalid`,
        password: await bcrypt.hash('StudentPassword9', 12),
        role: 'STUDENT',
        schoolId: otherFixture.schoolId,
        admissionNo: 'OTHER-1',
        grade: 9,
        curriculum: 'CBSE',
      },
      select: { id: true },
    })
    const otherSchoolReset = await context.request.post(apiUrl(`/api/teacher/students/${otherSchoolStudent.id}/reset-password`))
    expect(otherSchoolReset.status()).toBe(404)
  } finally {
    await context.clearCookies()
    if (otherFixture) await cleanFixture(otherFixture)
    await cleanFixture(fixture)
  }
})
