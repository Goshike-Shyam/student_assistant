import { SchoolYearEndWizard } from '@/components/school/SchoolYearEndWizard'

type PageProps = { params: Promise<{ id: string }> }

export default async function AdminSchoolRolloverPage({ params }: PageProps) {
  const { id } = await params
  return <SchoolYearEndWizard apiBase={`/api/admin/schools/${encodeURIComponent(id)}/rollover`} />
}
