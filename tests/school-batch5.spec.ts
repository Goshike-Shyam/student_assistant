import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { randomUUID } from 'node:crypto'
import { expect, request as playwrightRequest, test, type APIRequestContext } from '@playwright/test'
import { prisma } from '@/lib/prismaClient'

const enabled =
  process.env.SCHOOL_BATCH5_E2E === '1' &&
  Boolean(process.env.DATABASE_URL) &&
  process.env.NODE_ENV !== 'production' &&
  !process.env.DATABASE_URL?.toLowerCase().includes('veda_prod')

test.describe('school Batch 5 safety and report isolation', () => {
  test.skip(!enabled, 'Requires SCHOOL_BATCH5_E2E=1 and a non-production database')

  const nonce = randomUUID()
  const password = 'Batch5-Test-Pass1'
  const startedAt = new Date()
  const joinedAt = new Date(startedAt.getTime() - 3 * 86_400_000)
  const queryText = `=HYPERLINK("https://example.invalid", "demo") ${'sensitive-demo-text '.repeat(8)}`
  const schools: Array<{ id: bigint; email: string }> = []
  const students: Array<{ id: string; email: string; queryId?: string }> = []
  let schoolA: { id: bigint; email: string }
  let schoolB: { id: bigint; email: string }

  test.beforeAll(async () => {
    const passwordHash = await bcrypt.hash(password, 12)
    for (const suffix of ['a', 'b']) {
      const school = await prisma.school.create({
        data: {
          name: `Batch 5 report test ${suffix}`,
          schoolCode: `B5${nonce.replace(/-/g, '').slice(0, 10 - suffix.length).toUpperCase()}${suffix.toUpperCase()}`,
          boards: 'CBSE',
          status: 'TRIAL',
        },
        select: { id: true },
      })
      const email = `b5-report-${suffix}-${nonce}@example.invalid`
      await prisma.schoolAdmin.create({
        data: {
          schoolId: school.id,
          name: `Batch 5 Admin ${suffix}`,
          email,
          passwordHash,
          passwordSetAt: startedAt,
        },
      })
      schools.push({ id: school.id, email })
      const student = await prisma.user.create({
        data: {
          email: `b5-student-${suffix}-${nonce}@example.invalid`,
          name: `Batch 5 Student ${suffix}`,
          password: passwordHash,
          role: 'STUDENT',
          schoolId: school.id,
          schoolJoinedAt: joinedAt,
          createdAt: joinedAt,
          grade: 9,
          admissionNo: `B5-${suffix.toUpperCase()}-${nonce.slice(0, 6)}`,
        },
        select: { id: true, email: true },
      })
      const query = await prisma.searchQuery.create({
        data: {
          studentId: student.id,
          query: suffix === 'a' ? queryText : `Private school ${suffix} query`,
          subject: 'Mathematics',
          isFlagged: true,
          flagReason: 'Test safety flag',
          createdAt: startedAt,
        },
        select: { id: true },
      })
      if (suffix === 'a') {
        await prisma.searchQuery.create({
          data: {
            studentId: student.id,
            query: 'This pre-join flag must not be visible to the school.',
            subject: 'Mathematics',
            isFlagged: true,
            flagReason: 'Pre-join test flag',
            createdAt: new Date(joinedAt.getTime() - 1_000),
          },
        })
      }
      students.push({ ...student, queryId: query.id })
    }
    schoolA = schools[0]
    schoolB = schools[1]
  })

  test.afterAll(async () => {
    const studentIds = students.map((student) => student.id)
    if (studentIds.length) {
      await prisma.searchQuery.deleteMany({ where: { studentId: { in: studentIds } } })
      await prisma.user.deleteMany({ where: { id: { in: studentIds } } })
    }
    for (const school of schools) {
      await prisma.school.delete({ where: { id: school.id } })
    }
  })

  async function signedInRequest(email: string): Promise<APIRequestContext> {
    const context = await playwrightRequest.newContext({
      baseURL: process.env.TEST_BASE_URL ?? 'http://localhost:3000',
    })
    const response = await context.post('/api/school/auth/login', {
      data: { email, password },
    })
    expect(response.ok()).toBeTruthy()
    return context
  }

  test('scopes reports and flags to the session school; safety output stays truncated', async () => {
    const adminA = await signedInRequest(schoolA.email)
    const adminB = await signedInRequest(schoolB.email)
    const from = joinedAt.toISOString().slice(0, 10)
    const to = startedAt.toISOString().slice(0, 10)
    const range = `from=${from}&to=${to}`

    try {
      const [usageResponse, safetyResponse, schoolBResponse] = await Promise.all([
        adminA.get(`/api/school/reports/usage?${range}`),
        adminA.get(`/api/school/safety?${range}`),
        adminB.get(`/api/school/safety?${range}`),
      ])
      expect(usageResponse.ok()).toBeTruthy()
      const usage = await usageResponse.json()
      expect(usage.data.summary.totalStudents).toBe(1)
      expect(usage.data.summary.researchQueries).toBe(1)

      expect(safetyResponse.ok()).toBeTruthy()
      const safety = await safetyResponse.json()
      expect(safety.data.total).toBe(1)
      expect(safety.data.items[0].query.length).toBeLessThanOrEqual(83)
      expect(safety.data.items[0].query).not.toContain('sensitive-demo-text '.repeat(8))
      expect(JSON.stringify(safety)).not.toContain('pre-join')
      expect(JSON.stringify(safety)).not.toContain('AI response')

      const schoolBFlags = await schoolBResponse.json()
      expect(schoolBFlags.data.total).toBe(1)
      expect(schoolBFlags.data.items[0].studentName).toBe('Batch 5 Student B')
      expect(safety.data.items[0].studentName).toBe('Batch 5 Student A')

      const foreignPatch = await adminA.patch(`/api/school/safety/${students[1].queryId}`, {
        data: { status: 'REVIEWED', note: 'Must not cross tenants' },
      })
      expect(foreignPatch.status()).toBe(404)

      const ownPatch = await adminA.patch(`/api/school/safety/${students[0].queryId}`, {
        data: { status: 'REVIEWED', note: 'Reviewed in integration test' },
      })
      expect(ownPatch.ok()).toBeTruthy()
      const exportResponse = await adminA.get(`/api/school/export?report=safety&format=csv&${range}`)
      expect(exportResponse.ok()).toBeTruthy()
      const csv = await exportResponse.text()
      expect(csv.charCodeAt(0)).toBe(0xfeff)
      expect(csv).toContain("'=HYPERLINK")
      expect(csv).not.toContain('sensitive-demo-text '.repeat(8))
    } finally {
      await adminA.dispose()
      await adminB.dispose()
    }
  })
})
