import { NextRequest, NextResponse } from 'next/server'
import { logSchoolAudit } from '@/lib/school-audit'
import { requireSchool } from '@/lib/school-guard'
import { checkSchoolReportRefreshRateLimit } from '@/lib/rate-limit'
import {
  getOutcomesReport,
  getTeachersReport,
  getUsageReport,
  reportPresetRange,
  SchoolReportInputError,
  validateReportFilters,
} from '@/lib/school-reports'

interface RouteContext {
  params: Promise<{ report: string }>
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const { report } = await params
  if (!['usage', 'outcomes', 'teachers'].includes(report)) {
    return NextResponse.json({ error: 'Report not found' }, { status: 404 })
  }

  const query = request.nextUrl.searchParams
  try {
    const defaultRange = await reportPresetRange(guarded.context.schoolId, query.get('range') ?? '30')
    const filters = await validateReportFilters(guarded.context.schoolId, {
      from: query.get('from') ?? defaultRange.from,
      to: query.get('to') ?? defaultRange.to,
      grade: query.get('grade'),
      sectionId: query.get('sectionId'),
      subjectId: query.get('subjectId'),
    })
    const refresh = query.get('refresh') === '1'
    if (refresh) {
      const limit = await checkSchoolReportRefreshRateLimit(guarded.context.adminId)
      if (!limit.allowed) {
        return NextResponse.json({ error: 'Refresh limit reached. Try again later.' }, { status: 429 })
      }
      logSchoolAudit({
        actorType: 'SCHOOL_ADMIN',
        actorId: guarded.context.adminId.toString(),
        schoolId: guarded.context.schoolId,
        action: 'REPORT_REFRESHED',
        target: report,
        meta: { filters },
      })
    }

    if (report === 'usage') {
      return NextResponse.json(await getUsageReport(guarded.context.schoolId, filters, refresh))
    }
    if (report === 'outcomes') {
      const page = Number(query.get('page') ?? '1')
      if (!Number.isInteger(page) || page < 1) {
        return NextResponse.json({ error: 'Invalid page' }, { status: 400 })
      }
      const sortValue = query.get('sort')
      const sort = sortValue === 'grade' || sortValue === 'lastActive' || sortValue === 'practiceAverage'
        ? sortValue
        : 'name'
      const direction = query.get('direction') === 'desc' ? 'desc' : 'asc'
      return NextResponse.json(await getOutcomesReport(guarded.context.schoolId, filters, {
        page,
        search: query.get('search') ?? '',
        sort,
        direction,
      }, refresh))
    }
    return NextResponse.json(await getTeachersReport(guarded.context.schoolId, filters, refresh))
  } catch (error) {
    if (error instanceof SchoolReportInputError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    throw error
  }
}
