import 'server-only'
import { createHash } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prismaClient'
import { cacheGet, cacheSet, cacheIncr, cacheExpire } from '@/lib/cache/provider'

const REPORT_TTL_SECONDS = 300
const PAGE_SIZE = 25
const SUBMITTED_STATUSES = ['SUBMITTED', 'REVIEWED', 'RELEASED']

export interface SchoolReportFilters {
  from: string
  to: string
  grade?: string
  sectionId?: string
  subjectId?: string
}

export class SchoolReportInputError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 = 400,
  ) {
    super(message)
    this.name = 'SchoolReportInputError'
  }
}

function parseIsoDate(value: string | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value
    ? null
    : value
}

export async function reportPresetRange(
  schoolId: bigint,
  preset: string | null,
): Promise<{ from: string; to: string }> {
  const to = new Date()
  const toDate = to.toISOString().slice(0, 10)
  if (preset === 'academic-year') {
    const activeYear = await prisma.academicYear.findFirst({
      where: { schoolId, status: 'ACTIVE' },
      select: { startDate: true, endDate: true },
    })
    if (!activeYear) throw new SchoolReportInputError('No active academic year is configured')
    return {
      from: activeYear.startDate.toISOString().slice(0, 10),
      to: activeYear.endDate.toISOString().slice(0, 10),
    }
  }

  const days = preset === '7' ? 7 : preset === '90' ? 90 : 30
  const from = new Date(to)
  from.setUTCDate(from.getUTCDate() - (days - 1))
  return { from: from.toISOString().slice(0, 10), to: toDate }
}

export async function validateReportFilters(
  schoolId: bigint,
  input: {
    from: string | null
    to: string | null
    grade?: string | null
    sectionId?: string | null
    subjectId?: string | null
  },
): Promise<SchoolReportFilters> {
  const from = parseIsoDate(input.from)
  const to = parseIsoDate(input.to)
  if (!from || !to) throw new SchoolReportInputError('Use valid ISO dates for the report range')
  if (from > to) throw new SchoolReportInputError('The start date must be on or before the end date')
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1
  if (days > 366) throw new SchoolReportInputError('Report ranges cannot exceed 366 days')

  const grade = input.grade?.trim() || undefined
  const sectionId = input.sectionId?.trim() || undefined
  const subjectId = input.subjectId?.trim() || undefined
  if (grade && !/^(?:[1-9]|1[0-2])$/.test(grade)) {
    throw new SchoolReportInputError('Invalid grade')
  }
  if (sectionId && !/^\d+$/.test(sectionId)) throw new SchoolReportInputError('Invalid section')
  if (subjectId && subjectId.length > 60) throw new SchoolReportInputError('Invalid subject')

  if (grade) {
    const section = await prisma.schoolSection.findFirst({
      where: { schoolId, grade },
      select: { id: true },
    })
    if (!section) throw new SchoolReportInputError('Grade not found', 404)
  }
  if (sectionId) {
    const section = await prisma.schoolSection.findFirst({
      where: {
        id: BigInt(sectionId),
        schoolId,
        ...(grade ? { grade } : {}),
      },
      select: { id: true, grade: true, board: true },
    })
    if (!section) throw new SchoolReportInputError('Section not found', 404)
    if (subjectId) {
      const subject = await prisma.schoolGradeSubject.findFirst({
        where: { schoolId, grade: section.grade, board: section.board, subjectId },
        select: { id: true },
      })
      if (!subject) throw new SchoolReportInputError('Subject not found', 404)
    }
  } else if (subjectId) {
    const subject = await prisma.schoolGradeSubject.findFirst({
      where: {
        schoolId,
        subjectId,
        ...(grade ? { grade } : {}),
      },
      select: { id: true },
    })
    if (!subject) throw new SchoolReportInputError('Subject not found', 404)
  }

  return { from, to, ...(grade ? { grade } : {}), ...(sectionId ? { sectionId } : {}), ...(subjectId ? { subjectId } : {}) }
}

function dateBounds(filters: SchoolReportFilters) {
  return {
    from: new Date(`${filters.from}T00:00:00.000Z`),
    to: new Date(`${filters.to}T23:59:59.999Z`),
  }
}

function studentsCte(schoolId: bigint, filters: SchoolReportFilters): Prisma.Sql {
  const gradeFilter = filters.grade
    ? Prisma.sql`AND COALESCE(section.grade, student.grade::text) = ${filters.grade}`
    : Prisma.empty
  const sectionFilter = filters.sectionId
    ? Prisma.sql`AND student.section_id = ${BigInt(filters.sectionId)}`
    : Prisma.empty
  return Prisma.sql`
    WITH students AS (
      SELECT student.id, student.name, student."admissionNo" AS admission_no,
             student.grade, student.section_id, section.label AS section_label,
             COALESCE(section.grade, student.grade::text) AS grade_label,
             COALESCE(student.school_joined_at, student."createdAt") AS joined_at
      FROM "User" AS student
      LEFT JOIN school_sections AS section
        ON section.id = student.section_id AND section.school_id = student.school_id
      WHERE student.school_id = ${schoolId}
        AND student.role = 'STUDENT'
        ${gradeFilter}
        ${sectionFilter}
    )
  `
}

function activityCte(schoolId: bigint, filters: SchoolReportFilters): Prisma.Sql {
  const { from, to } = dateBounds(filters)
  const subjectFilter = (column: string) => filters.subjectId
    ? Prisma.sql`AND ${Prisma.raw(column)} = ${filters.subjectId}`
    : Prisma.empty
  const sessionScope = filters.subjectId
    ? Prisma.sql`AND FALSE`
    : Prisma.empty
  return Prisma.sql`
    ${studentsCte(schoolId, filters)},
    activity AS (
      SELECT s.id AS student_id, q."createdAt" AS activity_time, q.subject,
             'research'::text AS kind, NULL::numeric AS duration_secs
      FROM "SearchQuery" q
      JOIN students s ON s.id = q."studentId"
      WHERE q."createdAt" >= s.joined_at AND q."createdAt" BETWEEN ${from} AND ${to}
        ${subjectFilter('q.subject')}
      UNION ALL
      SELECT s.id, test.created_at, test.subject, 'practice_test', NULL::numeric
      FROM practice_tests test
      JOIN students s ON s.id = test.child_id
      WHERE test.created_at >= s.joined_at AND test.created_at BETWEEN ${from} AND ${to}
        ${subjectFilter('test.subject')}
      UNION ALL
      SELECT s.id, attempt.completed_at, test.subject, 'practice_attempt', NULL::numeric
      FROM practice_attempts attempt
      JOIN students s ON s.id = attempt.child_id
      JOIN practice_tests test ON test.id = attempt.practice_test_id
      WHERE attempt.completed_at IS NOT NULL
        AND attempt.completed_at >= s.joined_at AND attempt.completed_at BETWEEN ${from} AND ${to}
        ${subjectFilter('test.subject')}
      UNION ALL
      SELECT s.id, assignment."createdAt", assignment.subject, 'self_assignment', NULL::numeric
      FROM "GeneratedAssignment" assignment
      JOIN students s ON s.id = assignment."childId"
      WHERE assignment."createdAt" >= s.joined_at
        AND assignment."createdAt" BETWEEN ${from} AND ${to}
        ${subjectFilter('assignment.subject')}
      UNION ALL
      SELECT s.id, submission.submitted_at, assignment.subject, 'class_submission', NULL::numeric
      FROM teacher_assignment_submissions submission
      JOIN students s ON s.id = submission.child_id
      JOIN teacher_assignments assignment ON assignment.id = submission.teacher_assignment_id
      WHERE submission.submitted_at IS NOT NULL
        AND submission.status IN ('SUBMITTED', 'REVIEWED', 'RELEASED')
        AND submission.submitted_at >= s.joined_at
        AND submission.submitted_at BETWEEN ${from} AND ${to}
        ${subjectFilter('assignment.subject')}
      UNION ALL
      SELECT s.id, session.started_at, NULL::text, 'session', session.duration_secs::numeric
      FROM student_sessions session
      JOIN students s ON s.id = session.child_id
      WHERE session.started_at >= s.joined_at AND session.started_at BETWEEN ${from} AND ${to}
        ${sessionScope}
    )
  `
}

function latestActivityPart(): Prisma.Sql {
  return Prisma.sql`
    , latest_activity AS (
      SELECT s.id AS student_id, q."createdAt" AS activity_time
      FROM "SearchQuery" q JOIN students s ON s.id = q."studentId"
      WHERE q."createdAt" >= s.joined_at AND q."createdAt" <= NOW()
      UNION ALL
      SELECT s.id, attempt.completed_at
      FROM practice_attempts attempt JOIN students s ON s.id = attempt.child_id
      WHERE attempt.completed_at IS NOT NULL
        AND attempt.completed_at >= s.joined_at AND attempt.completed_at <= NOW()
      UNION ALL
      SELECT s.id, assignment."createdAt"
      FROM "GeneratedAssignment" assignment JOIN students s ON s.id = assignment."childId"
      WHERE assignment."createdAt" >= s.joined_at AND assignment."createdAt" <= NOW()
      UNION ALL
      SELECT s.id, submission.submitted_at
      FROM teacher_assignment_submissions submission JOIN students s ON s.id = submission.child_id
      WHERE submission.submitted_at IS NOT NULL
        AND submission.status IN ('SUBMITTED', 'REVIEWED', 'RELEASED')
        AND submission.submitted_at >= s.joined_at AND submission.submitted_at <= NOW()
      UNION ALL
      SELECT s.id, session.started_at
      FROM student_sessions session JOIN students s ON s.id = session.child_id
      WHERE session.started_at >= s.joined_at AND session.started_at <= NOW()
    )
  `
}

async function cachedReport<T>(
  schoolId: bigint,
  report: string,
  filters: unknown,
  refresh: boolean,
  load: () => Promise<T>,
): Promise<{ data: T; generatedAt: string }> {
  const versionKey = `sa:school:rpt:version:${schoolId}`
  const version = await cacheGet<number>(versionKey) ?? 0
  const filterHash = createHash('sha256').update(JSON.stringify({ filters, version })).digest('hex')
  const key = `sa:school:rpt:${schoolId}:${report}:${filterHash}`
  if (!refresh) {
    const cached = await cacheGet<{ data: T; generatedAt: string }>(key)
    if (cached) return cached
  }
  const data = await load()
  const result = { data, generatedAt: new Date().toISOString() }
  await cacheSet(key, result, REPORT_TTL_SECONDS)
  return result
}

function asNumber(value: unknown): number {
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? number : 0
}

export interface UsageReport {
  summary: {
    totalStudents: number
    activeStudents: number
    activeStudentPercent: number
    researchQueries: number
    practiceTestsGenerated: number
    practiceAttemptsCompleted: number
    selfAssignmentsCreated: number
    classAssignmentsSubmitted: number
    classAssignmentsAssigned: number
    classAssignmentCompletionPercent: number
    sessions: number
    averageSessionMinutes: number
  }
  daily: Array<{ date: string; research: number; practice: number; assignments: number; sessions: number }>
  byGradeSection: Array<{ grade: string; section: string; activityCount: number; activeStudents: number }>
  bySubject: Array<{ subject: string; activityCount: number; activeStudents: number }>
  inactiveStudents: Array<{ id: string; name: string; admissionNo: string | null; grade: string; section: string; lastActive: string | null }>
}

export async function getUsageReport(
  schoolId: bigint,
  filters: SchoolReportFilters,
  refresh = false,
) {
  return cachedReport<UsageReport>(schoolId, 'usage', filters, refresh, async () => {
    const cte = activityCte(schoolId, filters)
    const { from, to } = dateBounds(filters)
    const summaryRows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      ${cte}
      SELECT (SELECT COUNT(*) FROM students) AS total_students,
        COUNT(DISTINCT student_id) FILTER (
          WHERE kind IN ('research', 'practice_attempt', 'self_assignment', 'class_submission', 'session')
        ) AS active_students,
        COUNT(*) FILTER (WHERE kind = 'research') AS research_queries,
        COUNT(*) FILTER (WHERE kind = 'practice_test') AS practice_tests,
        COUNT(*) FILTER (WHERE kind = 'practice_attempt') AS practice_attempts,
        COUNT(*) FILTER (WHERE kind = 'self_assignment') AS self_assignments,
        COUNT(*) FILTER (WHERE kind = 'class_submission') AS class_submissions,
        (SELECT COUNT(*) FROM teacher_assignment_submissions submission
          JOIN students s ON s.id = submission.child_id
          JOIN teacher_assignments assignment ON assignment.id = submission.teacher_assignment_id
          WHERE submission.created_at >= s.joined_at AND submission.created_at BETWEEN ${from} AND ${to}
          ${filters.subjectId ? Prisma.sql`AND assignment.subject = ${filters.subjectId}` : Prisma.empty}
        ) AS class_assignments_assigned,
        COUNT(*) FILTER (WHERE kind = 'session') AS sessions,
        AVG(duration_secs) FILTER (WHERE kind = 'session') / 60.0 AS average_session_minutes
      FROM activity
    `)
    const summaryRow = summaryRows[0] ?? {}
    const totalStudents = asNumber(summaryRow.total_students)
    const activeStudents = asNumber(summaryRow.active_students)
    const classAssignmentsAssigned = asNumber(summaryRow.class_assignments_assigned)
    const classAssignmentsSubmitted = asNumber(summaryRow.class_submissions)

    const dailyRows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      ${cte}
      SELECT days.day::date AS day,
        COUNT(*) FILTER (WHERE activity.kind = 'research') AS research,
        COUNT(*) FILTER (WHERE activity.kind IN ('practice_test', 'practice_attempt')) AS practice,
        COUNT(*) FILTER (WHERE activity.kind IN ('self_assignment', 'class_submission')) AS assignments,
        COUNT(*) FILTER (WHERE activity.kind = 'session') AS sessions
      FROM generate_series(${filters.from}::date, ${filters.to}::date, INTERVAL '1 day') AS days(day)
      LEFT JOIN activity
        ON ((activity.activity_time AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')::date = days.day::date
      GROUP BY days.day
      ORDER BY days.day
    `)

    const gradeRows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      ${cte}
      SELECT COALESCE(s.grade_label, 'Unassigned') AS grade,
             COALESCE(s.section_label, 'Unassigned') AS section,
             COUNT(a.student_id) AS activity_count,
             COUNT(DISTINCT a.student_id) FILTER (
               WHERE a.kind IN ('research', 'practice_attempt', 'self_assignment', 'class_submission', 'session')
             ) AS active_students
      FROM students s
      LEFT JOIN activity a ON a.student_id = s.id
      GROUP BY s.grade_label, s.section_label
      ORDER BY grade, section
    `)

    const subjectRows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      ${cte}
      SELECT COALESCE(subject, 'Unspecified') AS subject,
             COUNT(*) AS activity_count,
             COUNT(DISTINCT student_id) FILTER (
               WHERE kind IN ('research', 'practice_attempt', 'self_assignment', 'class_submission', 'session')
             ) AS active_students
      FROM activity
      WHERE subject IS NOT NULL
      GROUP BY subject
      ORDER BY subject
    `)

    const inactiveRows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      ${studentsCte(schoolId, filters)}
      ${latestActivityPart()}
      SELECT s.id, s.name, s.admission_no, s.grade_label, s.section_label,
             MAX(a.activity_time) AS last_active
      FROM students s
      LEFT JOIN latest_activity a ON a.student_id = s.id
      GROUP BY s.id, s.name, s.admission_no, s.grade_label, s.section_label, s.joined_at
      HAVING s.joined_at <= NOW() - INTERVAL '14 days'
         AND (MAX(a.activity_time) IS NULL OR MAX(a.activity_time) <= NOW() - INTERVAL '14 days')
      ORDER BY last_active NULLS FIRST, s.name
    `)

    return {
      summary: {
        totalStudents,
        activeStudents,
        activeStudentPercent: totalStudents ? Math.round((activeStudents / totalStudents) * 1000) / 10 : 0,
        researchQueries: asNumber(summaryRow.research_queries),
        practiceTestsGenerated: asNumber(summaryRow.practice_tests),
        practiceAttemptsCompleted: asNumber(summaryRow.practice_attempts),
        selfAssignmentsCreated: asNumber(summaryRow.self_assignments),
        classAssignmentsSubmitted,
        classAssignmentsAssigned,
        classAssignmentCompletionPercent: classAssignmentsAssigned
          ? Math.round((classAssignmentsSubmitted / classAssignmentsAssigned) * 1000) / 10
          : 0,
        sessions: asNumber(summaryRow.sessions),
        averageSessionMinutes: Math.round(asNumber(summaryRow.average_session_minutes) * 10) / 10,
      },
      daily: dailyRows.map((row) => ({
        date: row.day instanceof Date ? row.day.toISOString().slice(0, 10) : String(row.day).slice(0, 10),
        research: asNumber(row.research),
        practice: asNumber(row.practice),
        assignments: asNumber(row.assignments),
        sessions: asNumber(row.sessions),
      })),
      byGradeSection: gradeRows.map((row) => ({
        grade: String(row.grade),
        section: String(row.section),
        activityCount: asNumber(row.activity_count),
        activeStudents: asNumber(row.active_students),
      })),
      bySubject: subjectRows.map((row) => ({
        subject: String(row.subject),
        activityCount: asNumber(row.activity_count),
        activeStudents: asNumber(row.active_students),
      })),
      inactiveStudents: inactiveRows.map((row) => ({
        id: String(row.id),
        name: String(row.name),
        admissionNo: row.admission_no == null ? null : String(row.admission_no),
        grade: row.grade_label == null ? 'Unassigned' : String(row.grade_label),
        section: row.section_label == null ? 'Unassigned' : String(row.section_label),
        lastActive: row.last_active instanceof Date ? row.last_active.toISOString() : null,
      })),
    }
  })
}

export interface StudentOutcomeOptions {
  page?: number
  search?: string
  sort?: 'name' | 'grade' | 'lastActive' | 'practiceAverage'
  direction?: 'asc' | 'desc'
  all?: boolean
}

export interface StudentOutcome {
  id: string
  name: string
  admissionNo: string | null
  grade: string
  section: string
  lastActive: string | null
  researchQueries: number
  practiceAttempts: number
  averagePracticePercent: number | null
  classAssignmentsSubmitted: number
  classAssignmentsAssigned: number
}

export interface OutcomesReport {
  overallPracticeAveragePercent: number | null
  averagePracticeByGrade: Array<{ grade: string; averagePercent: number | null; attempts: number; below50: number; from50To74: number; atLeast75: number }>
  averagePracticeBySection: Array<{ grade: string; section: string; averagePercent: number | null; attempts: number; below50: number; from50To74: number; atLeast75: number }>
  averagePracticeBySubject: Array<{ subject: string; averagePercent: number | null; attempts: number; below50: number; from50To74: number; atLeast75: number }>
  classAssignmentAveragePercent: number | null
  selfAssignmentAveragePercent: number | null
  students: StudentOutcome[]
  studentTotal: number
  needsAttention: StudentOutcome[]
  page: number
  pageSize: number
}

function practiceScoreSql(): Prisma.Sql {
  return Prisma.sql`CASE WHEN attempt.marks_possible > 0
    THEN attempt.marks_awarded::numeric / attempt.marks_possible::numeric * 100
    ELSE attempt.score::numeric END`
}

export async function getOutcomesReport(
  schoolId: bigint,
  filters: SchoolReportFilters,
  options: StudentOutcomeOptions = {},
  refresh = false,
) {
  const page = Math.max(1, Math.floor(options.page ?? 1))
  const search = options.search?.trim().slice(0, 100) ?? ''
  const sort = options.sort ?? 'name'
  const direction = options.direction === 'desc' ? 'desc' : 'asc'
  const cacheFilters = { ...filters, page, search, sort, direction, all: Boolean(options.all) }
  return cachedReport<OutcomesReport>(schoolId, 'outcomes', cacheFilters, refresh, async () => {
    const { from, to } = dateBounds(filters)
    const scope = studentsCte(schoolId, filters)
    const practiceScore = practiceScoreSql()
    const subjectFilter = filters.subjectId
      ? Prisma.sql`AND test.subject = ${filters.subjectId}`
      : Prisma.empty
    const practiceCte = Prisma.sql`
      ${scope},
      practice_scores AS (
        SELECT s.id AS student_id, s.grade_label, s.section_label, test.subject,
               ${practiceScore} AS score
        FROM practice_attempts attempt
        JOIN students s ON s.id = attempt.child_id
        JOIN practice_tests test ON test.id = attempt.practice_test_id
        WHERE attempt.completed_at IS NOT NULL
          AND attempt.completed_at >= s.joined_at AND attempt.completed_at BETWEEN ${from} AND ${to}
          ${subjectFilter}
      )
    `
    const bandExpressions = Prisma.sql`
      AVG(score) AS average_percent,
      COUNT(*) AS attempts,
      COUNT(*) FILTER (WHERE score < 50) AS below_50,
      COUNT(*) FILTER (WHERE score >= 50 AND score < 75) AS from_50_to_74,
      COUNT(*) FILTER (WHERE score >= 75) AS at_least_75
    `
    const gradeRows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      ${practiceCte}
      SELECT COALESCE(grade_label, 'Unassigned') AS grade, ${bandExpressions}
      FROM practice_scores GROUP BY grade_label ORDER BY grade
    `)
    const sectionRows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      ${practiceCte}
      SELECT COALESCE(grade_label, 'Unassigned') AS grade,
             COALESCE(section_label, 'Unassigned') AS section, ${bandExpressions}
      FROM practice_scores GROUP BY grade_label, section_label ORDER BY grade, section
    `)
    const subjectRows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      ${practiceCte}
      SELECT COALESCE(subject, 'Unspecified') AS subject, ${bandExpressions}
      FROM practice_scores GROUP BY subject ORDER BY subject
    `)

    const classAverageRows = await prisma.$queryRaw<Array<{ average_percent: number | null }>>(Prisma.sql`
      ${scope}
      SELECT AVG(submission.score::numeric / assignment.total_marks::numeric * 100) AS average_percent
      FROM teacher_assignment_submissions submission
      JOIN students s ON s.id = submission.child_id
      JOIN teacher_assignments assignment ON assignment.id = submission.teacher_assignment_id
      WHERE submission.submitted_at IS NOT NULL
        AND submission.status IN ('SUBMITTED', 'REVIEWED', 'RELEASED')
        AND submission.submitted_at >= s.joined_at
        AND submission.submitted_at BETWEEN ${from} AND ${to}
        AND assignment.total_marks > 0
        ${filters.subjectId ? Prisma.sql`AND assignment.subject = ${filters.subjectId}` : Prisma.empty}
    `)
    const selfAverageRows = await prisma.$queryRaw<Array<{ average_percent: number | null }>>(Prisma.sql`
      ${scope}
      SELECT AVG(assignment.score::numeric / assignment."totalMarks"::numeric * 100) AS average_percent
      FROM "GeneratedAssignment" assignment
      JOIN students s ON s.id = assignment."childId"
      WHERE assignment."createdAt" >= s.joined_at
        AND assignment."createdAt" BETWEEN ${from} AND ${to}
        AND assignment.score IS NOT NULL AND assignment."totalMarks" > 0
        ${filters.subjectId ? Prisma.sql`AND assignment.subject = ${filters.subjectId}` : Prisma.empty}
    `)

    const searchFilter = search
      ? Prisma.sql`AND (s.name ILIKE ${`%${search}%`} OR COALESCE(s.admission_no, '') ILIKE ${`%${search}%`})`
      : Prisma.empty
    const subjectSubFilter = filters.subjectId
      ? Prisma.sql`AND test.subject = ${filters.subjectId}`
      : Prisma.empty
    const subjectAssignmentFilter = filters.subjectId
      ? Prisma.sql`AND assignment.subject = ${filters.subjectId}`
      : Prisma.empty
    const sortColumn = sort === 'grade'
      ? Prisma.raw('grade_label')
      : sort === 'lastActive'
        ? Prisma.raw('last_active')
        : sort === 'practiceAverage'
          ? Prisma.raw('average_practice_percent')
          : Prisma.raw('name')
    const orderDirection = Prisma.raw(direction.toUpperCase())
    const pagination = options.all
      ? Prisma.sql`LIMIT 20001`
      : Prisma.sql`LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`
    const studentMetricsCte = Prisma.sql`
      ${studentsCte(schoolId, filters)}
      ${latestActivityPart()},
      student_metrics AS (
        SELECT s.id, s.name, s.admission_no, s.grade_label, s.section_label, s.joined_at,
          MAX(a.activity_time) AS last_active,
          (SELECT COUNT(*) FROM "SearchQuery" q
            WHERE q."studentId" = s.id AND q."createdAt" >= s.joined_at
              AND q."createdAt" BETWEEN ${from} AND ${to}
              ${filters.subjectId ? Prisma.sql`AND q.subject = ${filters.subjectId}` : Prisma.empty}
          ) AS research_queries,
          (SELECT COUNT(*) FROM practice_attempts attempt
            JOIN practice_tests test ON test.id = attempt.practice_test_id
            WHERE attempt.child_id = s.id AND attempt.completed_at IS NOT NULL
              AND attempt.completed_at >= s.joined_at AND attempt.completed_at BETWEEN ${from} AND ${to}
              ${subjectSubFilter}
          ) AS practice_attempts,
          (SELECT AVG(${practiceScore})
            FROM practice_attempts attempt
            JOIN practice_tests test ON test.id = attempt.practice_test_id
            WHERE attempt.child_id = s.id AND attempt.completed_at IS NOT NULL
              AND attempt.completed_at >= s.joined_at AND attempt.completed_at BETWEEN ${from} AND ${to}
              ${subjectSubFilter}
          ) AS average_practice_percent,
          (SELECT COUNT(*) FROM teacher_assignment_submissions submission
            JOIN teacher_assignments assignment ON assignment.id = submission.teacher_assignment_id
            WHERE submission.child_id = s.id AND submission.submitted_at IS NOT NULL
              AND submission.status IN ('SUBMITTED', 'REVIEWED', 'RELEASED')
              AND submission.submitted_at >= s.joined_at AND submission.submitted_at BETWEEN ${from} AND ${to}
              ${subjectAssignmentFilter}
          ) AS class_submitted,
          (SELECT COUNT(*) FROM teacher_assignment_submissions submission
            JOIN teacher_assignments assignment ON assignment.id = submission.teacher_assignment_id
            WHERE submission.child_id = s.id
              AND submission.created_at >= s.joined_at AND submission.created_at BETWEEN ${from} AND ${to}
              ${subjectAssignmentFilter}
          ) AS class_assigned
        FROM students s LEFT JOIN latest_activity a ON a.student_id = s.id
        ${searchFilter}
        GROUP BY s.id, s.name, s.admission_no, s.grade_label, s.section_label, s.joined_at
      )
    `
    const studentRows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      ${studentMetricsCte}
      SELECT * FROM student_metrics
      ORDER BY ${sortColumn} ${orderDirection} NULLS LAST, name ASC
      ${pagination}
    `)
    const attentionRows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      ${studentMetricsCte}
      SELECT * FROM student_metrics
      WHERE (practice_attempts >= 3 AND average_practice_percent < 50)
        OR (joined_at <= NOW() - INTERVAL '14 days'
          AND (last_active IS NULL OR last_active <= NOW() - INTERVAL '14 days'))
      ORDER BY last_active NULLS FIRST, name
      LIMIT ${PAGE_SIZE}
    `)
    const mapStudent = (row: Record<string, unknown>): StudentOutcome => ({
      id: String(row.id),
      name: String(row.name),
      admissionNo: row.admission_no == null ? null : String(row.admission_no),
      grade: row.grade_label == null ? 'Unassigned' : String(row.grade_label),
      section: row.section_label == null ? 'Unassigned' : String(row.section_label),
      lastActive: row.last_active instanceof Date ? row.last_active.toISOString() : null,
      researchQueries: asNumber(row.research_queries),
      practiceAttempts: asNumber(row.practice_attempts),
      averagePracticePercent: row.average_practice_percent == null ? null : asNumber(row.average_practice_percent),
      classAssignmentsSubmitted: asNumber(row.class_submitted),
      classAssignmentsAssigned: asNumber(row.class_assigned),
    })
    const students = studentRows.map(mapStudent)
    const countRows = await prisma.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`
      ${studentsCte(schoolId, filters)}
      SELECT COUNT(*) AS total FROM students s
      ${searchFilter}
    `)
    const studentTotal = asNumber(countRows[0]?.total)
    const needsAttention = attentionRows.map(mapStudent)
    const practiceAttemptCount = gradeRows.reduce((total, row) => total + asNumber(row.attempts), 0)
    const overallPracticeAveragePercent = practiceAttemptCount
      ? gradeRows.reduce(
          (total, row) => total + asNumber(row.average_percent) * asNumber(row.attempts),
          0,
        ) / practiceAttemptCount
      : null

    const mapBandRow = (row: Record<string, unknown>) => ({
      averagePercent: row.average_percent == null ? null : asNumber(row.average_percent),
      attempts: asNumber(row.attempts),
      below50: asNumber(row.below_50),
      from50To74: asNumber(row.from_50_to_74),
      atLeast75: asNumber(row.at_least_75),
    })
    return {
      overallPracticeAveragePercent,
      averagePracticeByGrade: gradeRows.map((row) => ({ grade: String(row.grade), ...mapBandRow(row) })),
      averagePracticeBySection: sectionRows.map((row) => ({
        grade: String(row.grade), section: String(row.section), ...mapBandRow(row),
      })),
      averagePracticeBySubject: subjectRows.map((row) => ({ subject: String(row.subject), ...mapBandRow(row) })),
      classAssignmentAveragePercent: classAverageRows[0]?.average_percent == null
        ? null
        : asNumber(classAverageRows[0].average_percent),
      selfAssignmentAveragePercent: selfAverageRows[0]?.average_percent == null
        ? null
        : asNumber(selfAverageRows[0].average_percent),
      students,
      studentTotal,
      needsAttention,
      page,
      pageSize: options.all ? studentRows.length : PAGE_SIZE,
    }
  })
}

export interface TeacherReport {
  teachers: Array<{
    teacherId: string
    name: string
    email: string
    classes: number
    assignmentsCreated: number
    published: number
    submissionRate: number
    pendingReview: number
    averageReviewHours: number | null
  }>
  assignments: Array<{
    id: string
    teacher: string
    className: string
    subject: string
    topic: string
    dueDate: string
    assigned: number
    submitted: number
    reviewed: number
    released: number
    overdue: number
  }>
}

export async function getTeachersReport(
  schoolId: bigint,
  filters: SchoolReportFilters,
  refresh = false,
) {
  return cachedReport<TeacherReport>(schoolId, 'teachers', filters, refresh, async () => {
    const { from, to } = dateBounds(filters)
    const scope = studentsCte(schoolId, filters)
    const teacherFilter = filters.subjectId
      ? Prisma.sql`AND assignment.subject = ${filters.subjectId}`
      : Prisma.empty
    const teacherRows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      ${scope}
      SELECT teacher.id, teacher.name, teacher.email,
        COUNT(DISTINCT tc.id) AS classes,
        COUNT(DISTINCT assignment.id) AS assignments_created,
        COUNT(DISTINCT assignment.id) FILTER (WHERE assignment.is_published) AS published,
        COUNT(DISTINCT submission.id) FILTER (
          WHERE submission.status IN ('SUBMITTED', 'REVIEWED', 'RELEASED')
            AND submission.submitted_at IS NOT NULL
            AND submission.submitted_at BETWEEN ${from} AND ${to}
            AND submission.submitted_at >= students.joined_at
        ) AS submitted,
        COUNT(DISTINCT submission.id) FILTER (
          WHERE submission.submitted_at IS NOT NULL AND submission.teacher_reviewed_at IS NULL
            AND submission.submitted_at BETWEEN ${from} AND ${to}
            AND submission.submitted_at >= students.joined_at
        ) AS pending_review,
        AVG(EXTRACT(EPOCH FROM (submission.teacher_reviewed_at - submission.submitted_at)) / 3600.0)
          FILTER (WHERE submission.teacher_reviewed_at IS NOT NULL AND submission.submitted_at IS NOT NULL
            AND submission.submitted_at BETWEEN ${from} AND ${to}
            AND submission.submitted_at >= students.joined_at) AS average_review_hours,
        COUNT(DISTINCT submission.id) FILTER (
          WHERE submission.created_at BETWEEN ${from} AND ${to}
            AND submission.created_at >= students.joined_at
        ) AS total_submissions
      FROM teachers teacher
      JOIN teacher_classes tc ON tc.teacher_id = teacher.id
      JOIN school_classes school_class
        ON school_class.teacher_class_id = tc.id AND school_class.school_id = ${schoolId}
      LEFT JOIN teacher_assignments assignment ON assignment.class_id = tc.id
        AND assignment.created_at BETWEEN ${from} AND ${to} ${teacherFilter}
      LEFT JOIN teacher_assignment_submissions submission
        ON submission.teacher_assignment_id = assignment.id
      LEFT JOIN students ON students.id = submission.child_id
      WHERE teacher.school_id = ${schoolId} AND teacher.school_status = 'APPROVED'
      GROUP BY teacher.id, teacher.name, teacher.email
      ORDER BY teacher.name
      LIMIT 20001
    `)
    const assignmentRows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      ${scope}
      SELECT assignment.id, teacher.name AS teacher, tc.class_name,
        assignment.subject, assignment.topic, assignment.due_date,
        COUNT(DISTINCT submission.id) FILTER (
          WHERE submission.created_at BETWEEN ${from} AND ${to}
            AND submission.created_at >= students.joined_at
        ) AS assigned,
        COUNT(DISTINCT submission.id) FILTER (
          WHERE submission.status IN ('SUBMITTED', 'REVIEWED', 'RELEASED')
            AND submission.submitted_at IS NOT NULL
            AND submission.submitted_at BETWEEN ${from} AND ${to}
            AND submission.submitted_at >= students.joined_at
        ) AS submitted,
        COUNT(DISTINCT submission.id) FILTER (WHERE submission.teacher_reviewed_at IS NOT NULL
          AND submission.teacher_reviewed_at >= students.joined_at
          AND submission.teacher_reviewed_at BETWEEN ${from} AND ${to}) AS reviewed,
        COUNT(DISTINCT submission.id) FILTER (WHERE submission.teacher_released_at IS NOT NULL
          AND submission.teacher_released_at >= students.joined_at
          AND submission.teacher_released_at BETWEEN ${from} AND ${to}) AS released,
        COUNT(DISTINCT submission.id) FILTER (WHERE submission.submitted_at IS NULL
          AND submission.created_at >= students.joined_at
          AND submission.created_at BETWEEN ${from} AND ${to}
          AND assignment.due_date < NOW()) AS overdue
      FROM teacher_assignments assignment
      JOIN teacher_classes tc ON tc.id = assignment.class_id
      JOIN teachers teacher ON teacher.id = tc.teacher_id
      JOIN school_classes school_class
        ON school_class.teacher_class_id = tc.id AND school_class.school_id = ${schoolId}
      LEFT JOIN teacher_assignment_submissions submission
        ON submission.teacher_assignment_id = assignment.id
      LEFT JOIN students ON students.id = submission.child_id
      WHERE teacher.school_id = ${schoolId} AND teacher.school_status = 'APPROVED'
        AND assignment.created_at BETWEEN ${from} AND ${to}
        ${teacherFilter}
      GROUP BY assignment.id, teacher.name, tc.class_name, assignment.subject, assignment.topic, assignment.due_date
      ORDER BY assignment.created_at DESC
      LIMIT 20001
    `)
    return {
      teachers: teacherRows.map((row) => {
        const total = asNumber(row.total_submissions)
        const submitted = asNumber(row.submitted)
        return {
          teacherId: String(row.id),
          name: String(row.name),
          email: String(row.email),
          classes: asNumber(row.classes),
          assignmentsCreated: asNumber(row.assignments_created),
          published: asNumber(row.published),
          submissionRate: total ? Math.round((submitted / total) * 1000) / 10 : 0,
          pendingReview: asNumber(row.pending_review),
          averageReviewHours: row.average_review_hours == null ? null : asNumber(row.average_review_hours),
        }
      }),
      assignments: assignmentRows.map((row) => ({
        id: String(row.id),
        teacher: String(row.teacher),
        className: String(row.class_name),
        subject: String(row.subject),
        topic: String(row.topic),
        dueDate: row.due_date instanceof Date ? row.due_date.toISOString() : String(row.due_date),
        assigned: asNumber(row.assigned),
        submitted: asNumber(row.submitted),
        reviewed: asNumber(row.reviewed),
        released: asNumber(row.released),
        overdue: asNumber(row.overdue),
      })),
    }
  })
}

export interface SafetyFilters extends SchoolReportFilters {
  status?: 'NEW' | 'REVIEWED'
  reason?: string
  page?: number
  all?: boolean
}

export interface SafetyReport {
  byReason: Array<{ reason: string; count: number }>
  items: Array<{
    id: string
    date: string
    studentName: string
    admissionNo: string | null
    section: string
    reason: string
    query: string
    status: 'NEW' | 'REVIEWED'
    note: string | null
  }>
  total: number
  page: number
  pageSize: number
  newLast30Days: number
}

export async function getSafetyReport(
  schoolId: bigint,
  filters: SafetyFilters,
  refresh = false,
) {
  const page = Math.max(1, Math.floor(filters.page ?? 1))
  const cacheFilters = { ...filters, page }
  return cachedReport<SafetyReport>(schoolId, 'safety', cacheFilters, refresh, async () => {
    const { from, to } = dateBounds(filters)
    const scope = studentsCte(schoolId, filters)
    const limit = filters.all ? 20001 : PAGE_SIZE
    const offset = filters.all ? 0 : (page - 1) * PAGE_SIZE
    const statusFilter = filters.status
      ? Prisma.sql`AND COALESCE(review.status, 'NEW') = ${filters.status}`
      : Prisma.empty
    const reasonFilter = filters.reason
      ? Prisma.sql`AND query.flag_reason = ${filters.reason}`
      : Prisma.empty
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      ${scope}
      SELECT query.id, query."createdAt" AS created_at, student.name,
        student.admission_no, student.section_label, query.flag_reason,
        CASE WHEN LENGTH(query.query) > 80 THEN LEFT(query.query, 80) || '...'
             ELSE query.query END AS query_excerpt,
        COALESCE(review.status, 'NEW') AS review_status, review.note
      FROM "SearchQuery" query
      JOIN students student ON student.id = query."studentId"
      LEFT JOIN school_flag_reviews review
        ON review.school_id = ${schoolId} AND review.query_id = query.id
      WHERE query.is_flagged = TRUE
        AND query."createdAt" >= student.joined_at
        AND query."createdAt" BETWEEN ${from} AND ${to}
        ${reasonFilter}
        ${statusFilter}
      ORDER BY query."createdAt" DESC, query.id
      LIMIT ${limit} OFFSET ${offset}
    `)
    const reasonRows = await prisma.$queryRaw<Array<{ reason: string | null; count: bigint }>>(Prisma.sql`
      ${scope}
      SELECT COALESCE(query.flag_reason, 'Unspecified') AS reason, COUNT(*) AS count
      FROM "SearchQuery" query
      JOIN students student ON student.id = query."studentId"
      WHERE query.is_flagged = TRUE AND query."createdAt" >= student.joined_at
        AND query."createdAt" BETWEEN ${from} AND ${to}
        ${reasonFilter}
      GROUP BY query.flag_reason ORDER BY reason
    `)
    const countRows = await prisma.$queryRaw<Array<{ total: bigint; new_30_days: bigint }>>(Prisma.sql`
      ${scope}
      SELECT COUNT(*) FILTER (WHERE ${filters.status ? Prisma.sql`COALESCE(review.status, 'NEW') = ${filters.status}` : Prisma.sql`TRUE`}) AS total,
        COUNT(*) FILTER (WHERE COALESCE(review.status, 'NEW') = 'NEW'
          AND query."createdAt" >= NOW() - INTERVAL '30 days') AS new_30_days
      FROM "SearchQuery" query
      JOIN students student ON student.id = query."studentId"
      LEFT JOIN school_flag_reviews review
        ON review.school_id = ${schoolId} AND review.query_id = query.id
      WHERE query.is_flagged = TRUE
        AND query."createdAt" >= student.joined_at AND query."createdAt" BETWEEN ${from} AND ${to}
        ${reasonFilter}
    `)
    return {
      byReason: reasonRows.map((row) => ({ reason: String(row.reason ?? 'Unspecified'), count: asNumber(row.count) })),
      items: rows.map((row) => ({
        id: String(row.id),
        date: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
        studentName: String(row.name),
        admissionNo: row.admission_no == null ? null : String(row.admission_no),
        section: row.section_label == null ? 'Unassigned' : String(row.section_label),
        reason: row.flag_reason == null ? 'Unspecified' : String(row.flag_reason),
        query: String(row.query_excerpt ?? ''),
        status: row.review_status === 'REVIEWED' ? 'REVIEWED' : 'NEW',
        note: row.note == null ? null : String(row.note),
      })),
      total: asNumber(countRows[0]?.total),
      page,
      pageSize: filters.all ? rows.length : PAGE_SIZE,
      newLast30Days: asNumber(countRows[0]?.new_30_days),
    }
  })
}

export async function updateSafetyReview(
  schoolId: bigint,
  adminId: bigint,
  queryId: string,
  status: 'REVIEWED' | 'NEW',
  note: string | null,
): Promise<void> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT query.id
    FROM "SearchQuery" query
    JOIN "User" student ON student.id = query."studentId"
    WHERE query.id = ${queryId}
      AND student.school_id = ${schoolId}
      AND student.role = 'STUDENT'
      AND query."createdAt" >= COALESCE(student.school_joined_at, student."createdAt")
    LIMIT 1
  `)
  if (!rows[0]) throw new SchoolReportInputError('Flag not found', 404)
  await prisma.schoolFlagReview.upsert({
    where: { schoolId_queryId: { schoolId, queryId } },
    create: { schoolId, queryId, status, note, reviewedBy: adminId },
    update: { status, note, reviewedBy: adminId, reviewedAt: new Date() },
  })
  const versionKey = `sa:school:rpt:version:${schoolId}`
  const version = await cacheIncr(versionKey)
  if (version === 1) await cacheExpire(versionKey, 365 * 24 * 60 * 60)
}

export { PAGE_SIZE, SUBMITTED_STATUSES }
