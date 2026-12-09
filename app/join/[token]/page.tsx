import { JoinPage } from '@/components/join/JoinPage'

interface PageProps {
  params: Promise<{ token: string }>
}

export default async function JoinTokenPage({ params }: PageProps) {
  const { token } = await params
  return <JoinPage token={token} />
}
