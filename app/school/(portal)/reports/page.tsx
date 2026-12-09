import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prismaClient'
import { getSchoolSession } from '@/lib/school-auth'
import { reportPresetRange } from '@/lib/school-reports'
import { SchoolReportsClient } from './SchoolReportsClient'

interface PageProps {
  searchParams: Promise<Record<string, string | undefined>>
}

export default async function SchoolReportsPage({ searchParams }: PageProps) {
  const session = await getSchoolSession()
  if (!session) redirect('/school/login')
  const params = await searchParams
  const schoolId = BigInt(session.schoolId)
  const [activeYear, sections, subjects] = await Promise.all([
    prisma.academicYear.findFirst({
      where: { schoolId, status: 'ACTIVE' },
      select: { startDate: true, endDate: true },
    }),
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
  const academicYearRange = activeYear
    ? {
        from: activeYear.startDate.toISOString().slice(0, 10),
        to: activeYear.endDate.toISOString().slice(0, 10),
      }
    : null
  const defaultRange = params.range === 'academic-year' && academicYearRange
    ? academicYearRange
    : await reportPresetRange(schoolId, params.range === 'academic-year' ? '30' : params.range ?? '30')
  return (
    <SchoolReportsClient
      initialTab={params.tab === 'outcomes' || params.tab === 'teachers' ? params.tab : 'usage'}
      initialRange={{
        from: params.from ?? defaultRange.from,
        to: params.to ?? defaultRange.to,
        preset: params.range ?? '30',
        grade: params.grade ?? '',
        sectionId: params.sectionId ?? '',
        subjectId: params.subjectId ?? '',
      }}
      academicYearRange={academicYearRange}
      sections={sections.map((section) => ({
        id: section.id.toString(),
        grade: section.grade,
        label: section.label,
      }))}
      subjects={subjects.map((subject) => ({ id: subject.subjectId, grade: subject.grade }))}
    />
  )
}
