import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prismaClient'
import { getSchoolSession } from '@/lib/school-auth'
import { reportPresetRange } from '@/lib/school-reports'
import { SchoolSafetyClient } from './SchoolSafetyClient'

interface PageProps {
  searchParams: Promise<Record<string, string | undefined>>
}

export default async function SchoolSafetyPage({ searchParams }: PageProps) {
  const session = await getSchoolSession()
  if (!session) redirect('/school/login')
  const params = await searchParams
  const schoolId = BigInt(session.schoolId)
  const defaultRange = await reportPresetRange(
    schoolId,
    params.range === 'academic-year' ? '30' : params.range ?? '30',
  )
  const academicYear = await prisma.academicYear.findFirst({
    where: { schoolId, status: 'ACTIVE' },
    select: { startDate: true, endDate: true },
  })
  const academicYearRange = academicYear
    ? {
        from: academicYear.startDate.toISOString().slice(0, 10),
        to: academicYear.endDate.toISOString().slice(0, 10),
      }
    : null
  const [sections, subjects] = await Promise.all([
    prisma.schoolSection.findMany({
      where: { schoolId, academicYear: { status: 'ACTIVE' } },
      select: { id: true, grade: true, label: true },
      orderBy: [{ grade: 'asc' }, { label: 'asc' }],
    }),
    prisma.schoolGradeSubject.findMany({
      where: { schoolId },
      select: { subjectId: true, grade: true },
      distinct: ['subjectId', 'grade'],
      orderBy: [{ grade: 'asc' }, { subjectId: 'asc' }],
    }),
  ])
  return (
    <SchoolSafetyClient
      initialRange={{
        from: params.from ?? (params.range === 'academic-year' ? academicYearRange?.from : undefined) ?? defaultRange.from,
        to: params.to ?? (params.range === 'academic-year' ? academicYearRange?.to : undefined) ?? defaultRange.to,
        preset: params.range ?? '30',
        grade: params.grade ?? '',
        sectionId: params.sectionId ?? '',
        subjectId: params.subjectId ?? '',
      }}
      sections={sections.map((section) => ({
        id: section.id.toString(),
        grade: section.grade,
        label: section.label,
      }))}
      subjects={subjects.map((subject) => ({ id: subject.subjectId, grade: subject.grade }))}
      academicYearRange={academicYearRange}
      initialStatus={params.status === 'NEW' || params.status === 'REVIEWED' ? params.status : ''}
      initialReason={params.reason ?? ''}
      initialPage={params.page && /^\d+$/.test(params.page) ? Math.max(1, Number(params.page)) : 1}
    />
  )
}
