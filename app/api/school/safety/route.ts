import { NextRequest, NextResponse } from 'next/server'
import { requireSchool } from '@/lib/school-guard'
import { checkSchoolReportRefreshRateLimit } from '@/lib/rate-limit'
import {
  getSafetyReport,
  reportPresetRange,
  SchoolReportInputError,
  validateReportFilters,
} from '@/lib/school-reports'

export async function GET(request: NextRequest) {
  const guarded = await requireSchool(request)
  if (!guarded.ok) return guarded.response
  const query = request.nextUrl.searchParams
  const defaultRange = await reportPresetRange(guarded.context.schoolId, query.get('range') ?? '30')
  try {
    const filters = await validateReportFilters(guarded.context.schoolId, {
      from: query.get('from') ?? defaultRange.from,
      to: query.get('to') ?? defaultRange.to,
      grade: query.get('grade'),
      sectionId: query.get('sectionId'),
      subjectId: query.get('subjectId'),
    })
    const statusValue = query.get('status')
    if (statusValue && statusValue !== 'NEW' && statusValue !== 'REVIEWED') {
      return NextResponse.json({ error: 'Invalid review status' }, { status: 400 })
    }
    const status = statusValue === 'NEW' || statusValue === 'REVIEWED' ? statusValue : undefined
    const page = Number(query.get('page') ?? '1')
    if (!Number.isInteger(page) || page < 1) {
      return NextResponse.json({ error: 'Invalid page' }, { status: 400 })
    }
    const refresh = query.get('refresh') === '1'
    if (refresh) {
      const limit = await checkSchoolReportRefreshRateLimit(guarded.context.adminId)
      if (!limit.allowed) {
        return NextResponse.json({ error: 'Refresh limit reached. Try again later.' }, { status: 429 })
      }
    }
    return NextResponse.json(await getSafetyReport(guarded.context.schoolId, {
      ...filters,
      ...(status ? { status } : {}),
      ...(query.get('reason') ? { reason: query.get('reason')!.slice(0, 200) } : {}),
      page,
    }, refresh))
  } catch (error) {
    if (error instanceof SchoolReportInputError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    throw error
  }
}
