import { SchoolDetails } from './SchoolDetails'

export default async function SchoolDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <SchoolDetails schoolId={id} />
}
