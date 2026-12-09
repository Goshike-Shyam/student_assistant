import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prismaClient'
import { logSchoolAudit } from '@/lib/school-audit'
import { requireSchool } from '@/lib/school-guard'
import { checkSchoolExportRateLimit } from '@/lib/rate-limit'
import {
  getOutcomesReport,
  getSafetyReport,
  getTeachersReport,
  getUsageReport,
  reportPresetRange,
  SchoolReportInputError,
  validateReportFilters,
} from '@/lib/school-reports'

type ExportRow = Record<string, string | number | boolean | null>

function csvCell(value: unknown): string {
  let text = value == null ? '' : String(value)
  if (/^[=+\-@\t]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

function toCsv(rows: ExportRow[]): string {
  if (rows.length === 0) return ''
  const headers = Object.keys(rows[0])
  return [headers, ...rows.map((row) => headers.map((header) => row[header] ?? ''))]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n')
}

export async function GET(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const query = request.nextUrl.searchParams
  const report = query.get('report')
  if (!report || !['usage', 'outcomes', 'teachers', 'assignments', 'students', 'safety'].includes(report)) {
    return NextResponse.json({ error: 'Choose a supported report' }, { status: 400 })
  }
  if (query.get('format') !== 'csv') {
    return NextResponse.json({ error: 'Only CSV exports are supported' }, { status: 400 })
  }
  const rateLimit = await checkSchoolExportRateLimit(guarded.context.adminId)
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: 'Export limit reached. Try again later.' }, { status: 429 })
  }

  try {
    const defaultRange = await reportPresetRange(guarded.context.schoolId, query.get('range') ?? '30')
    const filters = await validateReportFilters(guarded.context.schoolId, {
      from: query.get('from') ?? defaultRange.from,
      to: query.get('to') ?? defaultRange.to,
      grade: query.get('grade'),
      sectionId: query.get('sectionId'),
      subjectId: query.get('subjectId'),
    })
    let rows: ExportRow[] = []
    let rowCount = 0

    if (report === 'usage') {
      const { data } = await getUsageReport(guarded.context.schoolId, filters)
      rows = Object.entries(data.summary).map(([metric, value]) => ({ metric, value }))
      rowCount = rows.length
    } else if (report === 'outcomes' || report === 'students') {
      const { data } = await getOutcomesReport(guarded.context.schoolId, filters, { all: true })
      rowCount = data.studentTotal
      rows = data.students.map((student) => ({
        name: student.name,
        admissionNo: student.admissionNo,
        grade: student.grade,
        section: student.section,
        lastActive: student.lastActive,
        researchQueries: student.researchQueries,
        practiceAttempts: student.practiceAttempts,
        averagePracticePercent: student.averagePracticePercent,
        classAssignmentsSubmitted: student.classAssignmentsSubmitted,
        classAssignmentsAssigned: student.classAssignmentsAssigned,
      }))
    } else if (report === 'teachers') {
      const { data } = await getTeachersReport(guarded.context.schoolId, filters)
      rows = data.teachers.map((teacher) => ({ ...teacher }))
      rowCount = rows.length
    } else if (report === 'assignments') {
      const { data } = await getTeachersReport(guarded.context.schoolId, filters)
      rows = data.assignments.map((assignment) => ({ ...assignment }))
      rowCount = rows.length
    } else {
      const status = query.get('status')
      if (status && status !== 'NEW' && status !== 'REVIEWED') {
        return NextResponse.json({ error: 'Invalid review status' }, { status: 400 })
      }
      const reason = query.get('reason')?.slice(0, 200)
      const { data } = await getSafetyReport(guarded.context.schoolId, {
        ...filters,
        ...(status ? { status: status as 'NEW' | 'REVIEWED' } : {}),
        ...(reason ? { reason } : {}),
        all: true,
      })
      rows = data.items.map((item) => ({
        date: item.date,
        studentName: item.studentName,
        admissionNo: item.admissionNo,
        section: item.section,
        reason: item.reason,
        query: item.query,
        status: item.status,
        note: item.note,
      }))
      rowCount = data.total
    }

    logSchoolAudit({
      actorType: 'SCHOOL_ADMIN',
      actorId: guarded.context.adminId.toString(),
      schoolId: guarded.context.schoolId,
      action: 'REPORT_EXPORTED',
      target: report,
      meta: { report, filters, rowCount },
    })
    if (rowCount > 20_000 || rows.length > 20_000) {
      return NextResponse.json({
        error: 'This export exceeds 20,000 rows. Narrow the date range or filters and try again.',
      }, { status: 413 })
    }

    const school = await prisma.school.findUnique({
      where: { id: guarded.context.schoolId },
      select: { schoolCode: true },
    })
    if (!school) return NextResponse.json({ error: 'School not found' }, { status: 404 })
    const code = school.schoolCode.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'school'
    const filename = `school-${code}-${report}-${new Date().toISOString().slice(0, 10)}.csv`
    return new NextResponse(`\uFEFF${toCsv(rows)}`, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    if (error instanceof SchoolReportInputError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    throw error
  }
}
