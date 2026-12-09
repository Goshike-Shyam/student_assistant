import { JoinPage } from '@/components/join/JoinPage'

interface PageProps {
  searchParams: Promise<{ code?: string; role?: string }>
}

export default async function JoinStartPage({ searchParams }: PageProps) {
  const params = await searchParams
  const role = params.role === 'STUDENT' || params.role === 'TEACHER' ? params.role : undefined
  return <JoinPage schoolCode={params.code} role={role} />
}
