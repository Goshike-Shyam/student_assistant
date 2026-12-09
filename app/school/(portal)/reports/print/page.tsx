import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prismaClient'
import { getSchoolSession } from '@/lib/school-auth'
import {
  getOutcomesReport,
  getSafetyReport,
  getTeachersReport,
  getUsageReport,
  reportPresetRange,
  SchoolReportInputError,
  validateReportFilters,
} from '@/lib/school-reports'
import { PrintReportClient } from './PrintReportClient'

interface PageProps {
  searchParams: Promise<Record<string, string | undefined>>
}

export default async function SchoolPrintReportPage({ searchParams }: PageProps) {
  const session = await getSchoolSession()
  if (!session) redirect('/school/login')
  const params = await searchParams
  const report = params.report ?? 'usage'
  if (!['usage', 'outcomes', 'teachers', 'safety', 'assignments', 'students'].includes(report)) {
    return <p role="alert" className="m-6">Choose a supported report to print.</p>
  }
  const schoolId = BigInt(session.schoolId)
  try {
    const defaultRange = await reportPresetRange(schoolId, params.range ?? '30')
    const filters = await validateReportFilters(schoolId, {
      from: params.from ?? defaultRange.from,
      to: params.to ?? defaultRange.to,
      grade: params.grade,
      sectionId: params.sectionId,
      subjectId: params.subjectId,
    })
    const admin = await prisma.schoolAdmin.findUnique({
      where: { id: BigInt(session.sub) },
      select: { school: { select: { name: true, logoUrl: true } } },
    })
    if (!admin) redirect('/school/login')
    let data: unknown
    if (report === 'usage') {
      data = (await getUsageReport(schoolId, filters)).data
    } else if (report === 'teachers' || report === 'assignments') {
      data = (await getTeachersReport(schoolId, filters)).data
    } else if (report === 'safety') {
      data = (await getSafetyReport(schoolId, {
        ...filters,
        status: params.status === 'NEW' || params.status === 'REVIEWED' ? params.status : undefined,
        reason: params.reason,
        all: true,
      })).data
    } else {
      data = (await getOutcomesReport(schoolId, filters, { all: true })).data
    }
    return (
      <PrintReportClient
        report={report}
        schoolName={admin.school.name}
        logoUrl={admin.school.logoUrl}
        filters={filters}
        generatedAt={new Date().toISOString()}
        data={data}
      />
    )
  } catch (error) {
    if (error instanceof SchoolReportInputError) {
      return <p role="alert" className="m-6 text-red-800">{error.message}</p>
    }
    throw error
  }
}
